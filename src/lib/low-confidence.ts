// i7 (B402 / t4-5-10): what the prediction cards say when the model has low
// confidence. Until i7 they claimed «una base cercana al 50/50» while the bar
// drew the model's figure as it came (0.706, 0.694, 0.664 in the 1095 and 1099
// cards). The model is the ingestion's business; the sentence just stops
// promising what the bar does not do. One source for both cards
// (market-model-comparison.tsx and matchup/prediction-section.tsx).
export const LOW_CONFIDENCE_NOTE =
  "Uno de los peleadores tiene poco historial en la UFC y al modelo le faltan datos para fiarse de su cifra. La barra enseña la probabilidad tal como sale: tómala como una referencia, no como un favorito real.";
