// Fotos reais do Cantinho. Ponha o arquivo em public/fotos/ e o caminho aqui (ex.: "/fotos/feijoada.jpg").
// Sem foto (null), a seção fica só na tipografia. Nada de foto gerada por IA nem de banco de imagens.
// Originais em midias-brutas/ (fora do git e do deploy). O next/image serve WebP/AVIF no tamanho da tela.
export const FOTOS: Record<"marmitas" | "marmitasLarga" | "cantinho2012", string | null> = {
  marmitas: "/fotos/marmitas.jpg", // "O que vai na feijoada" e prévia do link
  marmitasLarga: "/fotos/marmitas-larga.jpg", // faixa do cardápio
  cantinho2012: null, // "A história"
};

// Vídeos em public/videos/<nome>.webm|.mp4 e o poster <nome>.jpg (quadro do próprio vídeo).
export const VIDEOS = {
  abertura: "abertura", // marmitas na mesa e depois a feijoada sendo mexida no caldeirão
  embalagem: "embalagem", // fechando a sacola, em "Como funciona"
};

// Acompanhamentos por tamanho (o resto do cardápio vem do cadastro de produtos).
// shortcut: por id de produto; virar campo do produto se mudar de tamanho com frequência.
export const ACOMPANHAMENTOS: Record<string, string> = {
  "feijoada-individual": "arroz, couve, farofa, abacaxi e torresmo",
  "feijoada-2": "arroz, couve, farofa, abacaxi e torresmo",
  "feijoada-3": "arroz, couve, farofa, abacaxi e torresmo",
};
