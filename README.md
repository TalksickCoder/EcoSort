# EcoSort
A static environmental science project with photo recognition, waste classification, a sample simulation, editable material decisions and session statistics.

## Run on your Mac
Open a terminal in the extracted project folder and run:
```sh
python3 -m http.server 8000
```
Visit http://localhost:8000. No API key is required. Internet is needed to download the pretrained model on first use. The AI suggests a material category using zero-shot CLIP image classification. It is a classroom prototype, not a validated waste detector. One clear item per image works best. The manual and sample modes work without the model. Image processing takes place in the browser.

## Publish using GitHub and Vercel
1. Go to https://github.com/new and create a repository named ecosort.
2. Upload index.html, style.css, app.js, README.md and vercel.json into the root of that repository, then commit.
3. Visit https://vercel.com/new, connect your GitHub account and import ecosort.
4. Use framework preset Other. Leave root as the repository root, build command empty, and output directory as the default. Click Deploy.
5. Open the generated Vercel URL and test a sample and a photo. Future GitHub commits trigger redeployment.

## Limitations
Photo recognition is a pretrained general vision model, not trained on a dedicated waste dataset. Ambiguous predictions require confirmation. Recyclability is dependent on local collection and item condition. E-waste and batteries require a dedicated collection route. No claims about accuracy or real-world diversion are made. History is session-only.
