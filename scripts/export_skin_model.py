"""One-time CPU conversion of pretrained ViT. No training or patient images."""
from pathlib import Path
import hashlib, json, shutil, tempfile, zipfile
import numpy as np
import torch
import onnx
import onnxruntime as ort
from onnxruntime.quantization import quantize_dynamic, QuantType
from transformers import AutoModelForImageClassification, AutoImageProcessor
from huggingface_hub import model_info

MODEL_ID = 'LaurianeMD/vit-skin-disease'
# Verified published revision, resolved to full git commit at conversion time.
REVISION = '1b4fcca'
LABELS = ['Acne','Actinic Keratosis','Benign Tumors','Bullous','Candidiasis','Drug Eruption','Eczema','Infestations Bites','Lichen','Lupus','Moles','Psoriasis','Rosacea','Seborrh Keratoses','Skin Cancer','Sun Sunlight Damage','Tinea','Unknown Normal','Vascular Tumors','Vasculitis','Vitiligo','Warts']


def export_model():
    out = Path('tibyan-model-files').resolve()
    out.mkdir(exist_ok=True)
    revision = model_info(MODEL_ID, revision=REVISION).sha
    processor = AutoImageProcessor.from_pretrained(MODEL_ID, revision=revision, trust_remote_code=False)
    model = AutoModelForImageClassification.from_pretrained(MODEL_ID, revision=revision, trust_remote_code=False, attn_implementation='eager', use_safetensors=True).cpu().eval()
    assert [model.config.id2label[i] for i in range(22)] == LABELS, 'Unexpected label order; stop.'
    assert processor.size == {'height':224,'width':224} and list(processor.image_mean)==[.5]*3 and list(processor.image_std)==[.5]*3 and abs(processor.rescale_factor-1/255)<1e-9 and int(processor.resample)==2, 'Unexpected preprocessing; stop.'
    class Wrapper(torch.nn.Module):
        def __init__(self, base):
            super().__init__(); self.base=base
        def forward(self, pixel_values):
            return self.base(pixel_values=pixel_values).logits
    wrapper=Wrapper(model).eval()
    torch.set_num_threads(2)
    test=torch.from_numpy(np.random.default_rng(13).uniform(-1,1,(1,3,224,224)).astype(np.float32))
    with tempfile.TemporaryDirectory() as tmp:
        raw=Path(tmp)/'model.onnx'
        with torch.no_grad():
            expected=wrapper(test).numpy()
            torch.onnx.export(wrapper, (test,), str(raw), input_names=['pixel_values'], output_names=['logits'], opset_version=17, dynamo=False, do_constant_folding=True)
        onnx.checker.check_model(str(raw))
        target=out/'model_quantized.onnx'
        quantize_dynamic(str(raw),str(target),weight_type=QuantType.QInt8,per_channel=True,op_types_to_quantize=['MatMul','Gemm'])
        onnx.checker.check_model(str(target))
        options=ort.SessionOptions(); options.intra_op_num_threads=2
        session=ort.InferenceSession(str(target),sess_options=options,providers=['CPUExecutionProvider'])
        actual=session.run(['logits'],{'pixel_values':test.numpy()})[0]
        assert actual.shape==(1,22) and np.isfinite(actual).all(), 'Invalid ONNX output.'
        print('Synthetic input numerical comparison (not clinical accuracy):',float(np.max(np.abs(expected-actual))))
        print('Synthetic top class FP32 vs INT8:',int(expected.argmax()),int(actual.argmax()))
    model_bytes=target.stat().st_size
    if model_bytes>=99_000_000:
        raise RuntimeError(f'Quantized model is {model_bytes} bytes; exceeds intended GitHub single-file budget. Do not push until resolved.')
    manifest={'source':MODEL_ID,'revision':revision,'labels':LABELS,'sha256':hashlib.sha256(target.read_bytes()).hexdigest(),'bytes':model_bytes,'format':'onnx-int8','purpose':'research-only'}
    (out/'manifest.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
    processor.save_pretrained(out)
    model.config.save_pretrained(out)
    # Preserve source attribution and license with modified weights.
    from huggingface_hub import hf_hub_download
    readme=hf_hub_download(MODEL_ID,'README.md',revision=revision)
    shutil.copyfile(readme,out/'ORIGINAL_MODEL_CARD.md')
    license_here=Path('APACHE-2.0.txt')
    if not license_here.exists():
        # Colab only: fetch standard license text from Apache, no data uploads.
        from urllib.request import urlretrieve
        urlretrieve('https://www.apache.org/licenses/LICENSE-2.0.txt',license_here)
    shutil.copyfile(license_here,out/'LICENSE.txt')
    (out/'NOTICE.txt').write_text(f'Derived from {MODEL_ID} at {revision}. Original model author listed in ORIGINAL_MODEL_CARD.md. Converted to ONNX and dynamically quantized (INT8); no retraining. Apache-2.0. Research/education only, no clinical validation. Quantization may alter outputs.\n',encoding='utf-8')
    archive=Path('tibyan-model-files.zip')
    with zipfile.ZipFile(archive,'w',compression=zipfile.ZIP_STORED) as z:
        for f in sorted(out.iterdir()):
            if f.is_file(): z.write(f,'public/tibyan-ai/model/'+f.name)
    print(f'Created {archive}: {model_bytes/1e6:.1f} MB model. Copy the public folder into the project root.')
    return archive

if __name__=='__main__': export_model()
