import importlib.util
import io
import json
import hashlib
import http.client
from http.server import HTTPServer
import threading
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch, Mock
from urllib.error import HTTPError
import numpy as np

spec = importlib.util.spec_from_file_location('tibyan_skin', Path(__file__).resolve().parents[1] / 'api' / 'skin.py')
skin = importlib.util.module_from_spec(spec)
spec.loader.exec_module(skin)

class SkinApiTests(unittest.TestCase):
    def test_preprocess(self):
        raw = bytes([0, 128, 255]) * (224 * 224)
        actual = skin.prepare_input(raw)
        self.assertEqual(actual.shape, (1, 3, 224, 224))
        self.assertEqual(actual.dtype, np.float32)
        np.testing.assert_allclose(actual[0, :, 0, 0], [-1, 128/127.5-1, 1], rtol=1e-6)
        with self.assertRaises(ValueError): skin.prepare_input(raw[:-1])

    def test_softmax(self):
        raw = np.zeros((1,22)); raw[0,6] = 1000
        scores = skin.softmax(raw)
        self.assertEqual(len(scores), 22); self.assertAlmostEqual(sum(scores),1)
        self.assertEqual(max(range(22), key=scores.__getitem__),6)
        with self.assertRaises(ValueError): skin.softmax(np.ones((1,21)))
        with self.assertRaises(ValueError): skin.softmax(np.full((1,22),np.nan))

    def test_gate_fails_closed(self):
        with patch.dict(os.environ, {}, clear=True):
            with self.assertRaises(skin.ApiError) as e: skin.require_enabled()
            self.assertEqual(e.exception.code,'DISABLED')
        with patch.dict(os.environ, {'TIBYAN_SKIN_SERVER_ENABLED':'true'}, clear=True):
            skin.require_enabled()  # No UID configuration needed.
        with self.assertRaises(skin.ApiError) as e: skin.authenticate(None)
        self.assertEqual(e.exception.status,401)

    def test_auth_all_registered_accounts(self):
        response=Mock(); response.__enter__=Mock(return_value=response); response.__exit__=Mock(return_value=False)
        opener=Mock(); opener.open.return_value=response
        with patch.dict(os.environ,{'SUPABASE_URL':'https://example.supabase.co','SUPABASE_ANON_KEY':'test','TIBYAN_SKIN_ALLOWED_USER_IDS':'old-account'},clear=True), patch.object(skin,'build_opener',return_value=opener):
            for user_id in ['account-one','account-two','new-account']:
                response.read.return_value=json.dumps({'id':user_id,'is_anonymous':False}).encode()
                self.assertEqual(skin.authenticate('Bearer synthetic-token'),user_id)
            # An old allowlist, if still set, cannot restrict new accounts.
            response.read.return_value=b'{"id":"guest","is_anonymous":true}'
            with self.assertRaises(skin.ApiError) as e: skin.authenticate('Bearer synthetic-token')
            self.assertEqual(e.exception.status,403)
            response.read.return_value=b'{}'
            with self.assertRaises(skin.ApiError) as e: skin.authenticate('Bearer synthetic-token')
            self.assertEqual(e.exception.status,401)
            opener.open.side_effect=HTTPError('https://example.supabase.co/auth/v1/user',401,'Unauthorized',None,None)
            with self.assertRaises(skin.ApiError) as e: skin.authenticate('Bearer invalid-token')
            self.assertEqual(e.exception.status,401)

    def test_manifest_hash_and_label_order(self):
        with TemporaryDirectory() as tmp:
            root=Path(tmp); fake=b'not-a-real-model'; (root/'model_quantized.onnx').write_bytes(fake)
            manifest={'source':'LaurianeMD/vit-skin-disease','revision':'1b4fcca-test','format':'onnx-int8','labels':skin.LABELS,'bytes':len(fake),'sha256':hashlib.sha256(fake).hexdigest()}
            (root/'manifest.json').write_text(json.dumps(manifest)); (root/'config.json').write_text(json.dumps({'id2label':dict(enumerate(skin.LABELS))})); (root/'preprocessor_config.json').write_text(json.dumps({'size':{'height':224,'width':224},'image_mean':[.5]*3,'image_std':[.5]*3,'rescale_factor':1/255,'resample':2}))
            self.assertEqual(skin.verify_model(root),root/'model_quantized.onnx')
            (root/'model_quantized.onnx').write_bytes(b'x'*len(fake))
            with self.assertRaises(ValueError): skin.verify_model(root)

    def test_download_model_verified_and_cached(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp) / 'metadata'; root.mkdir()
            payload = b'synthetic-model-bytes'
            manifest = {'source':'LaurianeMD/vit-skin-disease','revision':'1b4fcca-test','format':'onnx-int8','labels':skin.LABELS,'bytes':len(payload),'sha256':hashlib.sha256(payload).hexdigest()}
            (root/'manifest.json').write_text(json.dumps(manifest))
            (root/'config.json').write_text(json.dumps({'id2label':dict(enumerate(skin.LABELS))}))
            (root/'preprocessor_config.json').write_text(json.dumps({'size':{'height':224,'width':224},'image_mean':[.5]*3,'image_std':[.5]*3,'rescale_factor':1/255,'resample':2}))
            opener = Mock()
            opener.open.return_value = io.BytesIO(payload)
            with patch.dict(os.environ, {'TIBYAN_SKIN_MODEL_COMMIT':'a'*40}, clear=True), patch.object(skin.tempfile, 'gettempdir', return_value=tmp), patch.object(skin, 'build_opener', return_value=opener):
                downloaded = skin.resolve_model_file(root)
                self.assertEqual(downloaded.read_bytes(), payload)
                self.assertEqual(skin.resolve_model_file(root), downloaded)
                self.assertEqual(opener.open.call_count, 1)
                self.assertEqual(opener.open.call_args.args[0].full_url, 'https://raw.githubusercontent.com/alamalraawi-web/Tebyan/' + 'a'*40 + '/server_models/skin/model_quantized.onnx')
                # A bad or oversized response must not be cached or used.
                for bad in [b'bad', b'x'*len(payload), payload+b'x']:
                    downloaded.unlink(missing_ok=True)
                    opener.open.return_value = io.BytesIO(bad)
                    with self.assertRaises(skin.ApiError) as e:
                        skin.resolve_model_file(root)
                    self.assertEqual(e.exception.code, 'MODEL_DOWNLOAD')
                    self.assertFalse(downloaded.exists())
                    self.assertFalse(list(downloaded.parent.glob('*.part')))
                os.environ['TIBYAN_SKIN_MODEL_COMMIT'] = 'main'
                with self.assertRaises(skin.ApiError) as e:
                    skin.resolve_model_file(root)
                self.assertEqual(e.exception.code, 'MODEL_SETUP')

    def test_inference_contract_with_mock_session(self):
        fake=Mock(); fake.run.return_value=[np.arange(22).reshape(1,22)]
        with patch.object(skin,'get_session',return_value=fake):
            result=skin.classify(bytes(skin.BODY_SIZE))
            self.assertTrue(result['ok']); self.assertEqual(len(result['scores']),22)
            self.assertEqual(result['modelVersion'],skin.VERSION)
            self.assertEqual(fake.run.call_args.args[1]['pixel_values'].shape,(1,3,224,224))
            for _ in range(5):
                self.assertTrue(skin.classify(bytes(skin.BODY_SIZE))['ok'])
            self.assertEqual(fake.run.call_count,6)

    def test_busy_guard(self):
        with skin._inference_lock:
            with self.assertRaises(skin.ApiError) as e: skin.classify(bytes(skin.BODY_SIZE))
            self.assertEqual(e.exception.code,'BUSY')

    def test_http_contract_with_mock_session(self):
        fake=Mock(); fake.run.return_value=[np.arange(22).reshape(1,22)]
        server=HTTPServer(('127.0.0.1',0),skin.handler)
        thread=threading.Thread(target=server.serve_forever,daemon=True); thread.start()
        def request(method,body=None,headers=None):
            conn=http.client.HTTPConnection('127.0.0.1',server.server_port,timeout=3)
            try:
                conn.request(method,'/api/skin',body=body,headers=headers or {})
                reply=conn.getresponse(); return reply.status,json.loads(reply.read()),reply.getheader('Cache-Control')
            finally: conn.close()
        headers={'Content-Type':'application/octet-stream','Authorization':'Bearer synthetic','X-Tibyan-Research-Consent':'1'}
        try:
            self.assertEqual(request('GET')[0],405)
            with patch.dict(os.environ,{'TIBYAN_SKIN_SERVER_ENABLED':'true'},clear=True), patch.object(skin,'authenticate',return_value='test'), patch.object(skin,'get_session',return_value=fake):
                self.assertEqual(request('POST',b'bad',headers)[0],400)
                self.assertEqual(request('POST',bytes(skin.BODY_SIZE+1),headers)[0],413)
                self.assertEqual(request('POST',bytes(skin.BODY_SIZE),{'Content-Type':'text/plain'})[0],415)
                for _ in range(3):
                    status,result,cache=request('POST',bytes(skin.BODY_SIZE),headers)
                    self.assertEqual(status,200); self.assertEqual(len(result['scores']),22); self.assertIn('no-store',cache)
        finally:
            server.shutdown(); server.server_close(); thread.join(timeout=2)

if __name__=='__main__': unittest.main()
