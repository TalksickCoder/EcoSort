# EcoSort Classic

A browser-based environmental science project. One photo can produce multiple numbered crops, a separate material suggestion for each, and a sorting report. No hardware, account, API key, database or build step is required to run the project locally.

## Classic update

The original single-page lab now has an embedded logo, numbered regions, per-item suggestions, and a collapsible history and guide. The quick path also handles single isolated objects. Pending crops show progress. Possible matches need confirmation. When two views are close, a detector match can support a candidate if both views rank it highly.

## Run on a Mac

Extract the archive. Open Terminal in the folder that contains index.html and run

```sh
python3 -m http.server 8000
```

Visit [localhost](http://localhost:8000) in a current desktop browser. Opening index.html directly may block JavaScript modules and workers. Camera access needs HTTPS or localhost and camera permission.

## Update a GitHub and Vercel project

1. Copy everything in this archive to the existing repository root, keeping the assets folder intact. Replace the old index.html, style.css and vercel.json. The old app.js is unused.
2. Commit the files to the branch connected to Vercel. Keep the project's root at the folder containing index.html. Use the Other framework preset without a build command.
3. Open the deployment and test a new photo. If opening a new project instead, import that repository in Vercel with the same settings.

## Try the scanner

- The optional four-item sample illustrates the controls with four pre-labelled crops. It does not count towards your session. Choose “scan the sample” to discard the preset labels and run the same pipeline as your uploads.
- Upload, drop, paste or photograph items. Try an evenly lit flat surface with a gap between items. Files are limited to 25 MB and the longest processed side is capped at 2,560 pixels.
- The first live scan downloads around 150 to 310 MB of model weights plus the runtime. Separated objects on plain backgrounds use just the classifier. The object detector downloads on demand for complex scenes or Deep scan. A current desktop browser and a stable Wi-Fi connection work best. The browser may cache the files. A slow or memory-limited device can take several minutes. Select Cancel to return to the previous view.
- Select a box or its row to see disposal guidance and possible matches. Change the material, edit the crop, save a PNG or remove a false detection. Add missed item lets you draw a box or adjust the four edges with a keyboard. Scan crop checks that area independently.
- Export downloads a CSV with one record per item. Coordinates are in pixels of the processed image with the origin at the top left. The history section keeps only session labels and counts. A new scan of the current photo replaces its previous results. Reset session clears the photo and session.
- Sorting guide supports manual lookup and logging. Biodegradability and recycling eligibility can overlap. For instance, clean cardboard can belong to both counts. Unverified entries stay out of the sorted count.

## Recognition and limitations

The browser loads [Transformers.js](https://huggingface.co/docs/transformers.js/) from jsDelivr. It fetches quantized [OWL-ViT](https://huggingface.co/Xenova/owlvit-base-patch32) and [CLIP ViT-B/16](https://huggingface.co/Xenova/clip-vit-base-patch16) from Hugging Face. The app does not submit photos to a server. Processing runs in a module worker using WebAssembly and OffscreenCanvas. Third-party hosts must be reachable for initial model loading.

On complex scenes OWL-ViT proposes boxes. For the most thorough search, select Deep scan for small items and then Scan again. This checks four overlapping sections in addition to the full image and can be much slower on low-powered devices. A separate foreground detector looks for isolated shapes on plain backgrounds, including when the models are unavailable. Overlapping duplicate boxes are merged, with a limit of 16 automatic regions per photo. More can be added manually.

CLIP compares a tight crop and a wider crop with two different sets of descriptions. Unresolved disagreement prompts a check. Similarity scores are internal heuristics, not accuracy percentages. Without AI, labels require manual selection. A failed model download never substitutes example labels for a new upload.

This is a classroom simulation. Transparent objects, shadows, overlapping piles, tiny objects and unseen materials can produce false or missed results. The app cannot establish a product's exact composition, contamination level or local eligibility for collection. Confirm uncertain suggestions and follow local guidance.

## Checks

Run `node --test test.mjs` using Node 22 or later for the local test suite. Tests use controlled model responses to check geometry and decision logic separately from the model downloads. For a live check, scan the sample, a chair, two identical bottles, and a mixed photo from your own camera. Record missed items, duplicated regions and incorrect labels separately. The sample is not a benchmark.

The example is an AI-generated still life.
