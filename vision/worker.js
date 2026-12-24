// Détection de personnes hors du fil d'affichage : le jeu reste fluide pendant l'analyse.
const url = f => new URL(f, self.location.href).href;
let detector;
self.onmessage = async ({ data }) => {
  if (data.init) {
    try {
      const { ObjectDetector, FilesetResolver } = await import(url('vision_bundle.mjs'));
      const files = await FilesetResolver.forVisionTasks(url('wasm'));
      detector = await ObjectDetector.createFromOptions(files, {
        baseOptions: { modelAssetPath: url('personne.tflite') }, runningMode: 'VIDEO', categoryAllowlist: ['person'], scoreThreshold: .35, maxResults: 4,
      });
      self.postMessage({ ready: true });
    } catch (e) { self.postMessage({ error: String(e) }); }
    return;
  }
  const { frame } = data, w = frame.width, h = frame.height;
  let boxes = [], error;
  try { boxes = detector.detectForVideo(frame, performance.now()).detections.map(({ boundingBox: b }) => ({ x: (b.originX + b.width / 2) / w, y: (b.originY + b.height / 2) / h, w: b.width / w, h: b.height / h })); } catch (e) { error = String(e); }
  frame.close(); self.postMessage({ boxes, error });
};
