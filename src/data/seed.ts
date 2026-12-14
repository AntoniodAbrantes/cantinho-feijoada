// Dados iniciais (seção 5 do pedido). Fonte única: seed do Firestore e telas de exemplo.
import type { Cenario, Compra, FichaTecnica, ItemCompra, Loja, Premissas, Producao, Produto } from "@/lib/types";

const prem = (valor: number, origem = "", estimativa = false) => ({ valor, origem, estimativa });

export const premissas: Premissas = {
  rendimentoG: prem(24000, "3 kg de feijão; falta contar os potes", true),
  maoDeObraKg: prem(1000, "R$ 240 pela produção de 24 kg", true),
  temperos: prem(0, "Zerado; preencher se comprar"),
  gasEnergia: prem(0, "Zerado a pedido"),
  margemDesejadaBp: prem(2000, "Meta do preço mínimo"),
  ifoodComissaoBp: prem(1200, "Plano Básico, entrega própria. Pesquisa de 09/11/2026; confirmar na loja", true),
  ifoodOnlineBp: prem(320, "Pesquisa de 09/11/2026; confirmar na loja", true),
  ifoodBaseComissao: { valor: "liquido", origem: "Confirmar na loja", estimativa: true },
  ifoodMensalidade: prem(11000, "Só acima do limite de vendas no iFood", true),
  ifoodLimiteMensalidade: prem(180000, "Pesquisa de 09/11/2026", true),
  food99TaxaBp: prem(3129, "1º pedido: R$ 44,90 viraram R$ 30,85 (04/12/2026); confirmar no extrato", true),
  diasVendaMes: prem(13, "Sexta, sábado e domingo"),
  parteDiretoBp: prem(5000, "Site e WhatsApp", true),
  parteIfoodBp: prem(5000, "", true),
  parte99Bp: prem(0, "", true),
  taxaEntrega: prem(0, "Grátis até 4 km"),
  custoEntrega: prem(0, "Entrega pela loja; com parceiro, o valor vai no pedido"),
  das: prem(8205, "Confirmar com contador", true),
  divulgacao: prem(0, ""),
  outrosFixos: prem(0, ""),
  limiteMei: prem(8100000, "Regra de 2026"),
  maqDebitoBp: prem(89, "Nubank Tap to Pay"),
  maqCreditoBp: prem(309, "Nubank Tap to Pay, à vista"),
  maqCredito12xBp: prem(1238, "Não recomendado"),
};

const base = { custo: 0, pesoFeijoadaG: 0, embalagem: 0, ativoWhatsapp: true, ativoIfood: true, ativoSite: true, estimativas: [] as string[] };

// Bolinho: 30 por receita (6 porções de 5). Feijoada pelo custo, sem lucro. Sem panko e gás.
export const fichaBolinho: FichaTecnica = {
  rendimento: 30,
  porPorcao: 5,
  embalagem: 300,
  itens: [
    { nome: "Feijoada pronta", detalhe: "1 kg a R$ 19,63/kg", custo: 1963 },
    { nome: "Farinha de mandioca", detalhe: "0,509 kg a R$ 7,89/kg", custo: 402 },
    { nome: "Polvilho azedo", detalhe: "0,050 kg a R$ 20,99/kg", custo: 105 },
    { nome: "Bacon", detalhe: "0,400 kg a R$ 39,90/kg", custo: 1596 },
    { nome: "Couve", detalhe: "por receita", custo: 1000 },
    { nome: "Muçarela", detalhe: "0,200 kg a R$ 42,99/kg", custo: 860 },
    { nome: "Geleia de pimenta", detalhe: "1 pote de R$ 24,99", custo: 2499 },
    { nome: "Óleo", detalhe: "3 garrafas de R$ 9,99 fritam 3 receitas", custo: 999 },
  ],
};

export const produtos: Produto[] = [
  { ...base, id: "feijoada-individual", nome: "Feijoada individual", curto: "Individual", categoria: "feijoada", ordem: 1, precoWhatsapp: 3990, precoIfood: 4490, pesoFeijoadaG: 400, embalagem: 506 },
  { ...base, id: "feijoada-2", nome: "Feijoada para 2 pessoas", curto: "Pra 2", categoria: "feijoada", ordem: 2, precoWhatsapp: 7490, precoIfood: 7990, pesoFeijoadaG: 750, embalagem: 669, estimativas: ["embalagem"] },
  { ...base, id: "feijoada-3", nome: "Feijoada para 3 pessoas", curto: "Pra 3", categoria: "feijoada", ordem: 3, precoWhatsapp: 9490, precoIfood: 9990, pesoFeijoadaG: 1000, embalagem: 805, estimativas: ["embalagem"] },
  // Simples: fora do site; individual só no WhatsApp; 2 e 3 também no iFood. Peso e embalagem iguais aos da completa: não informados.
  { ...base, id: "simples-individual", nome: "Feijoada simples individual", curto: "Simples 1", categoria: "feijoada", ordem: 4, precoWhatsapp: 3690, precoIfood: 0, ativoIfood: false, pesoFeijoadaG: 400, embalagem: 506, estimativas: ["embalagem"] },
  { ...base, id: "simples-2", nome: "Feijoada simples para 2", curto: "Simples 2", categoria: "feijoada", ordem: 5, precoWhatsapp: 6990, precoIfood: 7390, pesoFeijoadaG: 750, embalagem: 669, estimativas: ["embalagem"] },
  { ...base, id: "simples-3", nome: "Feijoada simples para 3", curto: "Simples 3", categoria: "feijoada", ordem: 6, precoWhatsapp: 8790, precoIfood: 9190, pesoFeijoadaG: 1000, embalagem: 805, estimativas: ["embalagem"] },
  { ...base, id: "adicional-arroz", nome: "Adicional de arroz", curto: "Arroz", categoria: "adicional", ordem: 10, precoWhatsapp: 700, precoIfood: 800, estimativas: ["custo"] },
  { ...base, id: "adicional-farofa", nome: "Adicional de farofa", curto: "Farofa", categoria: "adicional", ordem: 11, precoWhatsapp: 600, precoIfood: 700, estimativas: ["custo"] },
  { ...base, id: "adicional-couve", nome: "Adicional de couve", curto: "Couve", categoria: "adicional", ordem: 12, precoWhatsapp: 700, precoIfood: 800, estimativas: ["custo"] },
  // iFood: preço vazio até o dono preencher; sem preço não aparece no canal.
  {
    ...base, id: "bolinho-feijoada", nome: "Bolinho de feijoada", curto: "Bolinho", categoria: "petisco", ordem: 15, precoWhatsapp: 2990, precoIfood: 0, custo: 1871,
    descricao: "5 bolinhos empanados e crocantes, recheados de couve, bacon e queijo. Acompanha geleia de pimenta.", ficha: fichaBolinho,
  },
  { ...base, id: "coca-lata", nome: "Coca-Cola lata", curto: "Coca lata", categoria: "bebida", ordem: 20, precoWhatsapp: 600, precoIfood: 700, custo: 377, estoque: 12, estimativas: ["custo"] },
  { ...base, id: "coca-zero-lata", nome: "Coca-Cola zero lata", curto: "Zero lata", categoria: "bebida", ordem: 21, precoWhatsapp: 600, precoIfood: 700, custo: 377, estoque: 12, estimativas: ["custo"] },
  { ...base, id: "coca-1l", nome: "Coca-Cola 1 L", curto: "Coca 1 L", categoria: "bebida", ordem: 22, precoWhatsapp: 1200, precoIfood: 1290, custo: 679, estoque: 6, estimativas: ["custo"] },
  { ...base, id: "coca-zero-1l", nome: "Coca-Cola zero 1 L", curto: "Zero 1 L", categoria: "bebida", ordem: 23, precoWhatsapp: 1200, precoIfood: 1290, custo: 679, estoque: 6, estimativas: ["custo"] },
];

// Horário ainda não definido: no modo "auto" sem horário a loja fica fechada; abre pelo botão manual.
export const loja: Loja = { modo: "auto", horarios: {} };

const ins = (nome: string, precoPago: number, pesoPacoteG: number | null, usadoG: number | null, custo: number, obs: string) =>
  ({ nome, precoPago, pesoPacoteG, usadoG, custo, obs });

export const producoes: Producao[] = [
  {
    id: "2026-11-11",
    data: "2026-11-11",
    rendimentoG: 24000,
    rendimentoEstimativa: true,
    insumos: [
      ins("Feijão preto", 999, 1000, 4000, 3996, "4 sacos de 1 kg (um de reserva)"),
      ins("Costela suína", 2976, 1245, 1245, 2976, "3 bandejas"),
      ins("Orelha suína", 3602, 1645, 1645, 3602, "3 bandejas"),
      ins("Pé suíno", 3357, 1533, 1533, 3357, "3 bandejas"),
      ins("Rabo suíno", 2864, 958, 958, 2864, "2 bandejas"),
      ins("Charque", 5657, 1260, 1260, 5657, "3 peças"),
      ins("Linguiça calabresa", 4915, 1450, 1450, 4915, "3 pacotes"),
      ins("Linguiça fininha Sadia", 2695, 614, 614, 2695, "2 pacotes"),
      ins("Linguiça paio", 3380, 740, 740, 3380, "2 pacotes de 370 g"),
      ins("Bacon", 4439, 1385, 1385, 4439, "4 pacotes"),
      ins("Farinha (farofa)", 699, 1000, 1000, 699, "Pacote inteiro no gasto"),
      ins("Manteiga", 2699, 500, 500, 2699, "Pote inteiro no gasto"),
      ins("Alho descascado", 2490, 1000, 1000, 2490, "Pacote inteiro no gasto"),
      ins("Arroz", 589, 1000, 4000, 2356, "4 pacotes presumidos"),
      ins("Ajuste para fechar com a nota", 110, null, null, 110, "Diferença para bater R$ 462,35"),
      ins("Couve", 0, null, null, 0, "Fora da nota; preencher quando souber"),
      ins("Laranja", 0, null, null, 0, "Fora da nota; preencher quando souber"),
    ],
  },
];

export const compras: Compra[] = [
  { id: "2026-11-11-embalagens", data: "2026-11-11", descricao: "Potes e sacos kraft", categoria: "embalagens", valor: 40631, obs: "Já com o desconto da nota" },
  { id: "2026-11-11-bombom", data: "2026-11-11", descricao: "Bombom Serenata de Amor 1 kg", categoria: "mimo", valor: 5669, obs: "Mesma nota das embalagens" },
  { id: "2026-11-11-ingredientes", data: "2026-11-11", descricao: "Carnes, feijão, arroz, farinha, manteiga e alho", categoria: "ingredientes", valor: 46235, obs: "Produção completa do fim de semana" },
  { id: "2026-11-12-divulgacao", data: "2026-11-12", descricao: "Panfletos de agradecimento e adesivos", categoria: "divulgacao", valor: 10000, obs: "" },
  { id: "2026-11-12-coca", data: "2026-11-12", descricao: "Coca-Cola: 4 fardos", categoria: "bebidas", valor: 17200, obs: "24 latas e 12 garrafas de 1 L" },
];

const it = (nome: string, qtd: number, unidade: ItemCompra["unidade"], preco: number, valor: number, para: string): ItemCompra => ({ nome, qtd, unidade, preco, valor, para });

// Nota de 26/11/2026: o seed confere a soma e não lança duas vezes (mesma data e total).
export const compra26nov: Compra = {
  id: "2026-11-26-mercado",
  data: "2026-11-26",
  descricao: "Rede Menor Preço (Estados): feijoada e bolinho",
  categoria: "ingredientes",
  valor: 45859,
  obs: "Débito · Feijoada R$ 305,96 · Bolinho R$ 152,63",
  itens: [
    it("Linguiça fininha Sadia (defumada)", 2, "un", 899, 1798, "Feijoada"),
    it("Pé suíno salgado", 0.595, "kg", 2190, 1303, "Feijoada"),
    it("Pé suíno salgado", 0.43, "kg", 2190, 942, "Feijoada"),
    it("Charque", 0.26, "kg", 4699, 1222, "Feijoada"),
    it("Charque", 0.285, "kg", 4699, 1339, "Feijoada"),
    it("Charque", 0.5, "kg", 4699, 2350, "Feijoada"),
    it("Linguiça calabresa Perdigão", 0.514, "kg", 2890, 1485, "Feijoada"),
    it("Linguiça calabresa Perdigão", 0.498, "kg", 2890, 1439, "Feijoada"),
    it("Paio Perdigão", 0.234, "kg", 5690, 1331, "Feijoada"),
    it("Paio Perdigão", 0.232, "kg", 5690, 1320, "Feijoada"),
    it("Paio Perdigão", 0.236, "kg", 5690, 1343, "Feijoada"),
    it("Bacon defumado Perdigão", 0.42, "kg", 3990, 1676, "Feijoada"),
    it("Bacon defumado Perdigão", 0.488, "kg", 3990, 1947, "Feijoada"),
    it("Bacon defumado Perdigão", 0.264, "kg", 3990, 1053, "Feijoada"),
    it("Bacon defumado Perdigão", 0.42, "kg", 3990, 1676, "Feijoada"),
    it("Óleo de soja Liza", 3, "un", 999, 2997, "Bolinho"),
    it("Vinagre de álcool", 1, "un", 439, 439, "Feijoada"),
    it("Queijo muçarela", 0.626, "kg", 4299, 2691, "Bolinho"),
    it("Farinha de mandioca", 1, "un", 789, 789, "Feijoada"),
    it("Farinha panko", 3, "un", 1659, 4977, "Bolinho"),
    it("Polvilho azedo Yoki", 1, "un", 2099, 2099, "Bolinho"),
    it("Arroz branco Tio João", 2, "un", 839, 1678, "Feijoada"),
    it("Geleia de pimenta Queens", 1, "un", 2499, 2499, "Bolinho"),
    it("Feijão preto Kicaldo", 3, "un", 1089, 3267, "Feijoada"),
    it("Manteiga", 1, "un", 2199, 2199, "Feijoada"),
  ],
};

// Diferença entre o total da nota e a soma dos itens (0 = bate).
export const diferencaNota = (c: Compra) => c.valor - (c.itens ?? []).reduce((s, i) => s + i.valor, 0);

export const cenarios: Cenario[] = [
  { id: "inicio", nome: "Início", ordem: 1, porDia: { "feijoada-individual": 2, "feijoada-2": 3, "feijoada-3": 1 } },
  { id: "meta", nome: "Meta", ordem: 2, porDia: { "feijoada-individual": 4, "feijoada-2": 5, "feijoada-3": 2 } },
  { id: "muito-bom", nome: "Muito bom", ordem: 3, porDia: { "feijoada-individual": 8, "feijoada-2": 10, "feijoada-3": 4 } },
];
