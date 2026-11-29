# OCR and Jev adapters

No paid API call is made unless its endpoint/model is configured in `.env`. Credentials are read from environment variables and are not included in stored effective run settings.

## PaddleOCR

`OCR_ENDPOINT` is the full HTTPS PaddleX **basic OCR serving** `/ocr` URL, not a model download URL or a generic layout-parser endpoint. Set `OCR_API_KEY` if the host requires bearer authentication. Set the actual hosted model/version in `config/pipeline.yaml` (`ocr.model`).

The worker posts JSON containing base64 PNG `file` and `fileType: 1`. It expects:

```json
{"result":{"ocrResults":[{"prunedResult":{
  "rec_texts":["Invoice Number: INV-1001"],
  "rec_scores":[0.98],
  "rec_boxes":[[10,20,250,45]]
}}]}}
```

`rec_polys` or `dt_polys` can substitute for `rec_boxes`. Coordinates must be in the submitted image's pixels. The worker maps them back to the original page's coordinates. A host with a different response schema needs its own adapter; the code never fabricates source rectangles from text-only responses.

The endpoint is a deployment assumption until tested with a real scanned invoice. Reference: [PaddleOCR OCR pipeline HTTP example](https://www.paddleocr.ai/v3.0.0/en/version3.x/pipeline_usage/OCR.html), [official serving guide](https://www.paddleocr.ai/main/en/version3.x/inference_deployment/serving/serving.html).

## Jev classification and field extraction

“Jev” is the pipeline's classification role, implemented here as an OpenAI-compatible Chat Completions adapter. No specific Jev product/API was supplied. Set:

```dotenv
JEV_ENDPOINT=https://api.openai.com/v1/chat/completions
JEV_API_KEY=
JEV_MODEL=
```

Use an available model in your own account that supports strict JSON-schema structured output. The adapter sends text regions, requests `invoice`, `purchase_order`, `other`, or `unknown`, and asks for fields with page IDs, region indexes and confidence. It validates the response and grounds each field against the exact source region. Confidence is a model score, not a calibrated probability.

My first choice for this implementation is a supported OpenAI model with Structured Outputs because it fits this contract directly. The [Chat Completions API reference](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create) describes its `json_schema` response format. Confirm the exact available model ID in your account rather than copying an old model name.

Gemini is another option with [structured-output support](https://ai.google.dev/gemini-api/docs/structured-output). Its native API requires a separate adapter; an OpenAI-compatible gateway must support the schema fields this implementation sends. Merely changing the endpoint is insufficient if the provider has a different request/response contract.

Choose after comparing both on the five included fixture types and your own invoices: field accuracy, source grounding, PO-versus-invoice classification, latency, cost per complete document, and unavailable-service behavior. No provider accuracy, live availability or price has been measured in this checkout.

If the service fails or produces invalid output, the stage is **pending**, extracted evidence remains searchable, and readiness cannot become fully Ready while invoice classification is required. Configure/fix the provider and rerun; that creates a new attempt and preserves the previous one.
