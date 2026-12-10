/**
 * Texto da proposta comercial de frete (rate proposal / rate quote) em inglês e português.
 * Escrito para brokers e embarcadores nos EUA: traz só o que o cliente precisa (rota,
 * equipamento, preço, acessórios e condições). Custos e margem nunca aparecem.
 *
 * Os valores dos acessórios (detention, layover, TONU…) são a tabela padrão da empresa;
 * ajuste aqui se a política comercial mudar.
 */
export const ACCESSORIALS = {
  detentionPerHour: 75,
  freeHours: 2,
  layoverPerDay: 300,
  tonu: 250,
  extraStop: 100,
  driverAssist: 150,
};

export const QUOTE_VALID_DAYS = 7;

type Vars = { customer: string; company: string; terms: number; validDays: number };

export const PROPOSAL_TEXT = {
  en: {
    title: "Freight Rate Proposal",
    proposalNo: "Proposal #",
    date: "Date",
    validUntil: "Valid until",
    preparedFor: "Prepared for",
    attention: "Attn.",
    carrier: "Carrier",
    intro: (v: Vars) =>
      `Thank you for the opportunity to quote this shipment. ${v.company} is pleased to offer the following all-in rate for the lane below, with a dedicated truck, an experienced driver and real-time visibility from pickup to delivery.`,
    shipment: "Shipment details",
    origin: "Pickup (origin)",
    stops: "Additional stops",
    destination: "Delivery (destination)",
    pickupDate: "Pickup date",
    equipment: "Equipment",
    loadedMiles: "Loaded miles",
    transit: "Estimated transit",
    days: (n: number) => (n <= 1 ? "1 day" : `${n} days`),
    reference: "Load / reference #",
    pricing: "Rate",
    linehaul: "Line haul — all-in rate (fuel surcharge included)",
    perMile: "Rate per loaded mile",
    stopsIncluded: (n: number) => `Includes ${n} additional stop${n === 1 ? "" : "s"} listed above`,
    total: "Total",
    accessorials: "Accessorial charges (only if they occur)",
    acc: {
      detention: (rate: number, free: number) => `Detention: $${rate}/hour after ${free} free hours at pickup or delivery`,
      layover: (rate: number) => `Layover: $${rate} per day`,
      tonu: (rate: number) => `Truck Ordered Not Used (TONU): $${rate}`,
      extraStop: (rate: number) => `Additional stop not listed above: $${rate} per stop`,
      lumper: "Lumper / unloading fees: billed at cost with receipt",
      driverAssist: (rate: number) => `Driver assist (load/unload): $${rate}`,
    },
    why: "Why CSL Deliveries",
    whyItems: [
      "Live check-in and check-out with GPS time stamps at every stop — detention is documented, never estimated.",
      "Signed BOL and POD photographed and sent the same day, so you can invoice without delay.",
      "Daily DOT pre-trip and post-trip inspections (DVIR) and a well-maintained fleet.",
      "One dedicated dispatcher as your single point of contact for updates, 24/7 during transit.",
    ],
    terms: "Terms & conditions",
    termsItems: (v: Vars) => [
      `This rate is valid for ${v.validDays} days from the proposal date and subject to equipment availability at the time of tender.`,
      "A signed rate confirmation is required before dispatch. Changes to pickup/delivery times, stops or commodity may affect the rate.",
      `Payment terms: Net ${v.terms} days from receipt of invoice and signed POD. Quick pay available upon request.`,
      "Auto liability and cargo insurance in force; certificate of insurance (COI) available upon request.",
      "Rates exclude hazardous materials, overweight or oversized freight unless stated above.",
    ],
    acceptance: "Acceptance",
    acceptanceText: (v: Vars) => `To accept, please sign below and return this proposal, or send us your rate confirmation referencing this proposal number. We look forward to hauling for ${v.customer}.`,
    customerSign: "Customer — name, signature and date",
    carrierSign: "Carrier — authorized signature",
    usdot: "USDOT",
    mc: "MC",
    page: (n: number, total: number) => `Page ${n} of ${total}`,
  },
  pt: {
    title: "Proposta Comercial de Frete",
    proposalNo: "Proposta nº",
    date: "Data",
    validUntil: "Válida até",
    preparedFor: "Preparada para",
    attention: "A/C",
    carrier: "Transportadora",
    intro: (v: Vars) =>
      `Agradecemos a oportunidade de cotar este transporte. A ${v.company} tem o prazer de apresentar o valor all-in abaixo para esta rota, com caminhão dedicado, motorista experiente e acompanhamento em tempo real da coleta à entrega.`,
    shipment: "Dados do transporte",
    origin: "Coleta (origem)",
    stops: "Paradas adicionais",
    destination: "Entrega (destino)",
    pickupDate: "Data da coleta",
    equipment: "Equipamento",
    loadedMiles: "Milhas carregadas",
    transit: "Tempo estimado de viagem",
    days: (n: number) => (n <= 1 ? "1 dia" : `${n} dias`),
    reference: "Nº da carga / referência",
    pricing: "Valor",
    linehaul: "Frete (line haul) — valor all-in, sobretaxa de combustível inclusa",
    perMile: "Valor por milha carregada",
    stopsIncluded: (n: number) => `Inclui ${n} ${n === 1 ? "parada adicional listada" : "paradas adicionais listadas"} acima`,
    total: "Total",
    accessorials: "Cobranças adicionais (somente se ocorrerem)",
    acc: {
      detention: (rate: number, free: number) => `Detention (espera): US$ ${rate}/hora após ${free} horas livres na coleta ou na entrega`,
      layover: (rate: number) => `Layover (pernoite aguardando): US$ ${rate} por dia`,
      tonu: (rate: number) => `Caminhão solicitado e não utilizado (TONU): US$ ${rate}`,
      extraStop: (rate: number) => `Parada adicional não listada acima: US$ ${rate} por parada`,
      lumper: "Lumper / descarga: repassado pelo valor do recibo",
      driverAssist: (rate: number) => `Ajuda do motorista na carga/descarga: US$ ${rate}`,
    },
    why: "Por que a CSL Deliveries",
    whyItems: [
      "Check-in e check-out com horário e GPS em cada parada — a espera é comprovada, nunca estimada.",
      "BOL e POD assinados fotografados e enviados no mesmo dia, para você faturar sem atraso.",
      "Inspeções diárias de pré e pós-viagem exigidas pelo DOT (DVIR) e frota com manutenção em dia.",
      "Um despachante dedicado como contato único para atualizações, 24/7 durante a viagem.",
    ],
    terms: "Condições",
    termsItems: (v: Vars) => [
      `Este valor é válido por ${v.validDays} dias a partir da data da proposta, sujeito à disponibilidade de equipamento no momento da contratação.`,
      "É necessária a rate confirmation assinada antes do despacho. Mudanças de horário, paradas ou mercadoria podem alterar o valor.",
      `Pagamento: ${v.terms} dias após o recebimento da fatura e do POD assinado. Pagamento antecipado (quick pay) disponível mediante solicitação.`,
      "Seguro de responsabilidade civil e de carga vigentes; certificado de seguro (COI) disponível mediante solicitação.",
      "O valor não inclui carga perigosa, com excesso de peso ou dimensão, salvo indicação acima.",
    ],
    acceptance: "Aceite",
    acceptanceText: (v: Vars) => `Para aceitar, assine abaixo e devolva esta proposta, ou envie sua rate confirmation citando o número desta proposta. Será um prazer transportar para a ${v.customer}.`,
    customerSign: "Cliente — nome, assinatura e data",
    carrierSign: "Transportadora — assinatura autorizada",
    usdot: "USDOT",
    mc: "MC",
    page: (n: number, total: number) => `Página ${n} de ${total}`,
  },
} as const;

export type ProposalLang = keyof typeof PROPOSAL_TEXT;
