// Dinheiro em centavos, percentuais em pontos-base (1% = 100), pesos em gramas.

export type Canal = "whatsapp" | "ifood" | "food99" | "site";
// Apps de entrega: cobram comissão e usam o preço do iFood.
export const ehApp = (c: Canal) => c === "ifood" || c === "food99";
export type Categoria = "feijoada" | "adicional" | "petisco" | "bebida";
export type FormaPagamento = "pix" | "dinheiro" | "debito" | "credito" | "ifood_online" | "food99_online";
// "novo": pedido do site esperando aceite (fora do faturamento e do estoque). Aceitar = virar "feito".
export type StatusPedido = "novo" | "feito" | "saiu" | "entregue" | "cancelado";

// Só "novo" e "cancelado" não contam: não entram nos totais nem baixam bebida.
export const conta = (s: StatusPedido) => s !== "novo" && s !== "cancelado";

// Feijoada simples (sem arroz e farofa): mesmos tamanhos da completa, ids "simples-*".
export const ehSimples = (p: { id: string }) => p.id.startsWith("simples");

export interface Produto {
  id: string;
  nome: string;
  curto: string; // rótulo do botão no lançamento
  categoria: Categoria;
  ordem: number;
  precoWhatsapp: number;
  precoIfood: number;
  ativoWhatsapp: boolean;
  ativoIfood: boolean;
  ativoSite?: boolean; // site usa o preço do WhatsApp; ausente = fora do site
  esgotadoSite?: boolean; // marcado à mão
  custo: number; // adicional e bebida; feijoada usa peso × custo/kg
  pesoFeijoadaG: number;
  embalagem: number;
  estoque?: number; // só bebida
  potes?: PartePote[]; // receita de embalagens: o que sai do estoque de potes por unidade vendida
  estimativas: string[]; // campos marcados "a confirmar"
  descricao?: string; // aparece no site
  ficha?: FichaTecnica; // petisco: o custo da porção sai daqui
}

// Ficha técnica de uma receita: custo da porção = total × porPorcao ÷ rendimento + embalagem.
export interface FichaTecnica {
  rendimento: number; // unidades por receita
  porPorcao: number; // unidades por porção vendida
  embalagem: number; // centavos por porção
  itens: { nome: string; detalhe: string; custo: number }[]; // custo por receita, em centavos
}

// Uma parte do produto e o pote em que ela vai. embalagemId "" = sem pote (ainda não definido).
export interface PartePote {
  parte: string;
  embalagemId: string;
}

// Potes e sacos. A quantidade pode ficar negativa (vendeu sem ter dado entrada): aparece em vermelho.
export interface Embalagem {
  id: string;
  nome: string;
  capacidadeMl: number | null;
  quantidade: number;
  minimo: number; // abaixo disso, alerta no painel
  custo: number | null; // unitário, da última compra; null = não informado
  ordem: number;
}

export type TipoMovimento = "venda" | "compra" | "ajuste" | "cancelamento";

export interface Movimento {
  id: string;
  em: number; // epoch ms
  dia: string;
  embalagemId: string;
  qtd: number; // + entrou, − saiu
  tipo: TipoMovimento;
  pedidoId: string | null;
  obs: string;
}

// config/estoque. Sem documento = estoque de potes ainda não começou: nada dá baixa.
export interface ConfigEstoque {
  sacoPorPedido: boolean;
  sacoId: string;
  desde: string; // pedidos deste dia em diante dão baixa
}

// baixas/{pedidoId}: o que o pedido já tirou do estoque. Mesma chave = nada a fazer (nunca baixa duas vezes).
export interface Baixa {
  id: string;
  potes: Record<string, number>;
  chave: string;
  em: number;
}

export interface Premissa<T = number> {
  valor: T;
  origem: string;
  estimativa: boolean;
}

export interface Premissas {
  rendimentoG: Premissa;
  maoDeObraKg: Premissa;
  temperos: Premissa;
  gasEnergia: Premissa;
  margemDesejadaBp: Premissa;
  ifoodComissaoBp: Premissa;
  ifoodOnlineBp: Premissa;
  ifoodBaseComissao: Premissa<"liquido" | "bruto">;
  ifoodMensalidade: Premissa;
  ifoodLimiteMensalidade: Premissa;
  food99TaxaBp: Premissa; // tudo que o 99Food desconta, numa taxa só
  diasVendaMes: Premissa;
  parteDiretoBp: Premissa; // projeção: divisão das vendas entre Site/WhatsApp, iFood e 99Food (soma 100%)
  parteIfoodBp: Premissa;
  parte99Bp: Premissa;
  taxaEntrega: Premissa;
  custoEntrega: Premissa;
  das: Premissa;
  divulgacao: Premissa;
  outrosFixos: Premissa;
  limiteMei: Premissa;
  maqDebitoBp: Premissa;
  maqCreditoBp: Premissa;
  maqCredito12xBp: Premissa;
}

export interface Insumo {
  nome: string;
  precoPago: number;
  pesoPacoteG: number | null;
  usadoG: number | null;
  custo: number;
  obs: string;
  compraId?: string; // puxado de uma compra lançada pela nota
  unidade?: "un"; // comprado por unidade (ex.: 3 abacaxis por R$ 10): pesoPacoteG e usadoG guardam quantas unidades, não gramas
}

// "encomenda": panela separada, só pros pedidos de encomenda que apontam pra ela. Ausente = fim de semana.
export type TipoProducao = "fim_de_semana" | "encomenda";

export interface Producao {
  id: string;
  tipo?: TipoProducao;
  data: string; // aaaa-mm-dd
  rendimentoG: number;
  rendimentoEstimativa: boolean;
  insumos: Insumo[];
}

export interface ItemPedido {
  produtoId: string;
  nome: string;
  categoria: Categoria;
  qtd: number;
  preco: number;
  custo: number; // unitário, já com embalagem e mão de obra
  maoDeObra: number; // unitário, para "fica com a família"
  pesoG: number; // feijoada por unidade
  embalagem?: number; // unitário, já dentro do custo; sai do custo se o pedido não usou pote
  brinde?: boolean; // feijoada de presente da fidelidade: preço = só a diferença da troca de tamanho
}

export interface Desconto {
  tipo: "valor" | "pct";
  informado: number; // centavos ou pontos-base
  motivo: string;
}

export interface TaxasCongeladas {
  comissaoBp: number;
  onlineBp: number;
  base: "liquido" | "bruto";
  pagamentoBp: number;
}

export interface PedidoBase {
  canal: Canal;
  itens: ItemPedido[];
  desconto: Desconto;
  taxaEntrega: number;
  custoEntrega: number;
  pagamento: FormaPagamento;
  taxas: TaxasCongeladas;
  semPote?: boolean; // "Usou pote?" = Não: nenhum pote sai do estoque nem entra no custo
  poteExtra?: PoteExtra | null; // pote a mais, além da receita: entra no custo, não é cobrado
  entregador?: Entregador; // ausente = "loja" (pedidos de antes do campo)
  marketingApp?: number; // centavos: desconto/marketing que o iFood ou a 99 cobra da loja neste pedido; entra no custo
}

// Quem levou: a loja ou um entregador parceiro (pago à parte, no custo da entrega).
export type Entregador = "loja" | "parceiro";

// tipo = opção escolhida (ex.: "Arroz 500"); custo unitário congelado na hora do pedido.
export interface PoteExtra {
  tipo: string;
  embalagemId: string;
  qtd: number;
  custo: number;
}

// Dinheiro que entrou de um pedido (sinal e quitação), com a data.
export interface Recebimento {
  valor: number;
  em: number; // epoch ms
}

export interface Pedido extends PedidoBase {
  id: string;
  criadoEm: number; // epoch ms
  dia: string;
  fimDeSemana: string;
  cliente: string;
  bairro: string;
  status: StatusPedido;
  obs: string;
  producaoId: string;
  // Pedidos do site
  numero?: number; // sequencial, para falar com o cliente
  telefone?: string; // só dígitos, com DDD
  endereco?: Endereco;
  local?: { lat: number; lng: number }; // pino do cliente no mapa
  distanciaKm?: number; // rota de carro da cozinha até o pino (ou linha reta × 1,3)
  trocoPara?: number;
  rastreio?: string; // id de rastreio/{token}: o que o cliente vê
  aceitoEm?: number;
  previsaoEm?: number; // hora prevista de chegada, escolhida no aceite
  agendadoPara?: number; // pedido do site agendado: começo da faixa de 30 min
  avaliacao?: Avaliacao;
  motivoRecusa?: string;
  // Encomenda: lembrete da véspera (disparado e visto ficam salvos pra não repetir)
  lembreteEm?: number | null; // null = zerado (data da encomenda mudou)
  lembreteVistoEm?: number | null;
  fidelidade?: Resgate; // pedido que resgatou o presente do Selo do Cantinho (não ganha selo)
  cupom?: string; // código do cupom usado no site (o desconto em si fica em `desconto`)
  pagamentos?: { sinal?: Recebimento; quitacao?: Recebimento }; // controle de sinal e quitação (encomendas)
}

// cupons/{CODIGO}. Usos saem dos pedidos com esse cupom (cancelado devolve). Regras opcionais.
export interface Cupom {
  id: string; // = código, em maiúsculas
  tipo: "valor" | "pct";
  valor: number; // centavos ou pontos-base
  ativo: boolean;
  validoAte?: string; // aaaa-mm-dd, vale o dia inteiro (Fortaleza)
  limiteUsos?: number;
  umPorTelefone: boolean;
  minimo?: number; // centavos, sobre os itens
  criadoEm: number;
}

// Selo do Cantinho: a cada `meta` pedidos entregues, uma feijoada de presente.
// "menor": o menor tamanho entre os pedidos do cartão; "maior": o maior.
export interface ConfigFidelidade {
  ativo: boolean;
  meta: number;
  regra: "menor" | "maior";
}

// O que o pedido de resgate guarda: o prêmio ganho, o que o cliente levou e quanto pagou na troca.
export interface Resgate {
  premioId: string;
  premioNome: string;
  escolhidoId: string;
  escolhidoNome: string;
  troca: number; // centavos; 0 = levou o tamanho ganho
}

// fidelidade/{telefone}: ajustes manuais de selo (+ ou −), com motivo.
export interface AjusteSelo {
  em: number;
  qtd: number;
  motivo: string;
}
// Um pedido no cartão: "vale" (entregue, conta selo), "caminho" (conta quando entregar), "resgate" (gastou o cartão).
export interface SeloResumo {
  em: number; // criadoEm do pedido: ordem dos selos
  g: number; // tamanho do pedido (maior feijoada paga), em gramas
  s: "vale" | "caminho" | "resgate";
}
export interface ClienteFidelidade {
  id: string; // telefone normalizado
  ajustes?: AjusteSelo[]; // só quem teve ajuste manual
  selos?: Record<string, SeloResumo>; // por id do pedido; mantido junto com cada mudança no pedido
  nome?: string; // do pedido mais recente que mexeu no cartão
  bairro?: string;
}

// config/tempo: tempo estimado de entrega que o site mostra. Histórico em tempoHistorico.
export type ModoTempo = "normal" | "movimentado" | "lotado" | "personalizado";
export interface TempoEntrega {
  modo: ModoTempo;
  min: number; // minutos
  max: number;
  em: number;
}

// Nota do cliente do site depois da entrega.
export interface Avaliacao {
  nota: number; // 1 a 5
  comentario: string;
  em: number;
}

export interface Endereco {
  rua: string;
  numero: string;
  bairro: string;
  complemento: string;
  referencia: string;
  cep?: string; // só dígitos
  cidade?: string;
}

// config/loja. Horário "hh:mm" no fuso de Fortaleza; dia sem horário = fechado.
export type DiaLoja = "sexta" | "sabado" | "domingo";
export interface Loja {
  modo: "auto" | "aberta" | "fechada";
  horarios: Partial<Record<DiaLoja, { inicio: string; fim: string }>>;
}

// "ingredientes" = da feijoada (nome antigo mantido pras compras já lançadas).
export type CategoriaCompra =
  | "ingredientes"
  | "ingredientes_bolinho"
  | "embalagens"
  | "bebidas"
  | "divulgacao"
  | "mimo"
  | "outros";

export interface Compra {
  id: string;
  data: string;
  descricao: string;
  categoria: CategoriaCompra;
  valor: number;
  obs: string;
  itens?: ItemCompra[]; // itens da nota, quando lançada com detalhe
  notaId?: string; // nota de onde veio; uma nota vira uma compra por categoria
  semNota?: boolean; // compra sem nota fiscal (feira, ambulante): lançada à mão
  pagamento?: Exclude<FormaPagamento, "ifood_online" | "food99_online">;
  potes?: EntradaPote[]; // embalagens: o que já entrou no estoque de potes por esta compra (não entra de novo)
  criadoEm?: number; // epoch ms; só as lançadas pelo MCP (as das telas não têm)
}

export interface EntradaPote {
  embalagemId: string;
  qtd: number;
}

export interface ItemCompra {
  nome: string;
  qtd: number; // kg ou unidades
  unidade: "kg" | "un";
  preco: number; // centavos por kg/un
  valor: number; // centavos, como na nota
  para: string; // produto que usa (ex.: "Feijoada", "Bolinho")
  // Lançada pela nota:
  nomeNota?: string; // como veio na nota (ex.: "LING CALAB PERDIGAO")
  desconto?: number; // centavos, do próprio item; valor já é o bruto da nota
}

// notas/{id}: id = chave de acesso, ou data+mercado+total quando não tem chave. Só cria, nunca sobrescreve.
// A foto não é guardada: com chave, a nota oficial fica na SEFAZ (linkSefaz).
export interface Nota {
  id: string;
  chave: string | null;
  data: string;
  mercado: string;
  cnpj: string;
  total: number; // centavos, o que foi pago
  desconto: number; // centavos, desconto da nota inteira
  pagamento: string;
  origem: "sefaz" | "foto";
  criadaEm: number;
}

// apelidos/{nome normalizado}: o que o dono escolheu da última vez para esse nome de nota.
export interface Apelido {
  id: string;
  nome: string; // nome que aparece na compra e na produção (ex.: "Linguiça calabresa Perdigão")
  categoria: CategoriaCompra;
}

// fechamentos/{dia-aaaa-mm-dd | fds-<sexta> | mes-aaaa-mm}: o que foi digitado, e, ao fechar, a foto das contas.
// Valores em centavos. null = não digitado.
export interface InformadoDia {
  ifood: number | null; // total de vendas do dia no app
  food99: number | null;
  marketing99: number | null; // despesas com marketing da 99 no dia: troca o marketing dos pedidos 99 do dia
  maquininha: number | null; // débito + crédito
  pix: number | null;
  dinheiro: number | null;
}
export interface InformadoMes {
  das: number;
  mensalidadeIfood: number;
  divulgacao: number;
  outrosFixos: number;
  recebidoIfood: number | null;
  recebido99: number | null;
  cenarioId: string | null; // cenário da Projeção pra comparar
}
export type TipoFechamento = "dia" | "fds" | "mes";
export interface Fechamento {
  id: string;
  tipo: TipoFechamento;
  de: string; // aaaa-mm-dd
  ate: string;
  informado: Partial<InformadoDia> | Partial<InformadoMes>;
  fechadoEm: number | null; // null = aberto (só o que foi digitado)
  fechadoPor: string | null; // e-mail de quem fechou
  chave: string | null; // hash dos pedidos e compras do período na hora de fechar
  itens: Record<string, string> | null; // "p:<id>" / "c:<id>" / "x:<id>" → hash de cada um, pro "Ver diferença"
  snapshot: Record<string, unknown> | null; // números calculados na hora de fechar
  estimativa: boolean; // alguma conta usou premissa a confirmar
}

export interface Cenario {
  id: string;
  nome: string;
  ordem: number;
  porDia: Record<string, number>; // produtoId → porções por dia
}
