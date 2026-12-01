import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { makeGeminiHandler } from "../_shared/gemini.ts";
serve(makeGeminiHandler(["tibyan", "general", "pharmacy", "eye", "children"], "tibyan"));
