# FleetProfit US

Viabilidade de rotas e gestão financeira para transportadoras com múltiplos caminhões nos EUA.
Interface em **inglês (EN-US)** e **português (PT-BR)**, valores sempre em **USD**, medidas em **milhas** e **galões**.

## Funcionalidades

| Módulo | O que faz |
|---|---|
| **Frota** | Caminhões (MPG, custos fixos mensais, reserva de manutenção $/mi), trailers (aluguel, consumo do reefer em gal/h) e motoristas (por milha carregada/vazia, % do bruto, diária ou por viagem). |
| **Route Analyzer** | Simula uma carga com caminhão + trailer + motorista: RPM bruto e real, CPM, lucro, margem, frete de equilíbrio, semáforo verde/amarelo/vermelho e gráfico de custos em tempo real. "Fechar carga" salva a rota e cria os lançamentos previstos. |
| **Mapa e milhas automáticas** | Autocomplete de cidades/endereços dos EUA (Photon/OpenStreetMap) para posição atual do caminhão, coleta, até 8 paradas intermediárias e entrega. Deadhead e loaded miles e o tempo de direção são calculados sozinhos (OpenRouteService perfil caminhão ou OSRM), com mapa Leaflet: deadhead tracejado, carga em linha sólida. Os campos continuam editáveis. |
| **Cargas** | Histórico com a análise congelada (snapshot). Mudar o status sincroniza o financeiro: *Entregue* reconhece receita e custos (competência), *Paga* registra a data de recebimento, *Cancelada* anula os previstos. |
| **Lançamentos e baixas** | Abas Todos / A receber / A pagar / Baixados, busca, vencimento com alerta de vencidos, baixa individual (data, valor efetivo, canal, nº de referência) ou em lote, e estorno de baixa. Receitas e despesas por caminhão ou overhead, com galões e estado do abastecimento (base para IFTA). |
| **Manutenção** | Planos preventivos por milhas e/ou dias (PM-A, PM-B, inspeção DOT, pneus) com status em dia / vence em breve / vencido, odômetro estimado (última leitura + milhas das cargas), histórico de serviços que lança a despesa no Financeiro e custo real de manutenção por milha comparado com a reserva. Alerta no dashboard. |
| **Dashboard** | Filtro global (período, frota consolidada, caminhão, só overhead, incluir previstos), KPIs, evolução mensal, ranking por caminhão e despesas por categoria. Todo gráfico tem visão em tabela. |
| **Cartões de crédito** | Cartões com dia de fechamento, vencimento e limite. Compras no cartão caem automaticamente na fatura certa (vencimento = vencimento da fatura). Tela de faturas: atual (por categoria), fechadas a pagar, vencidas, histórico, uso do limite e "Pagar fatura" que baixa todas as compras de uma vez. |
| **Relatórios** | Lucratividade por rota (lane), por broker (com prazo médio de pagamento e saldo em aberto) e por motorista, além de recebíveis por idade (a vencer, 1–30, 31–60, 61–90, 90+ dias). Colunas ordenáveis. |
| **DRE / Income Statement** | Gross Revenue → Direct Variable Costs → Gross Profit → Fixed/Operating Expenses → Net Operating Income, com indicadores, comparação com o período anterior (valor e variação), barras de % da receita, "para onde vai cada $1", exportação CSV e versão para impressão/PDF. |
| **Configurações** | Dados da empresa, parâmetros da calculadora (rateio por dia ou por milha, faixas do semáforo), histórico de diesel e custos recorrentes com geração mensal idempotente. |
| **Acesso** | Login por e-mail/senha. Papéis: Owner, Admin, Dispatcher (opera cargas, não vê o P&L) e Viewer (somente leitura). |

## Stack

- Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · shadcn/ui (Radix) · Lucide · Recharts 3
- PostgreSQL + Prisma 7 (driver adapter `@prisma/adapter-pg`) — Supabase ou Neon
- Auth.js v5 (Credentials + JWT) · next-intl 4 · next-themes · Zod 4 · Vitest

## Estrutura

```
prisma/
  schema.prisma          # modelo de dados (multiempresa)
  migrations/            # migrações versionadas
  seed.ts                # dados de demonstração (6 meses)
prisma.config.ts         # URL do banco para a CLI (Prisma 7)
messages/en.json, pt.json
src/
  app/(auth)/            # login e cadastro
  app/(app)/             # área logada: dashboard, analyzer, routes, fleet, finance, settings
  app/api/               # Auth.js e exportação CSV
  components/            # ui (shadcn), layout, fleet, analyzer, finance, charts, settings
  lib/calc/              # motor de viabilidade (função pura, testada)
  lib/finance/           # categorias do DRE, períodos, linhas do balancete
  server/actions/        # Server Actions (validação Zod + permissão por papel)
  server/queries/        # consultas e agregações
  proxy.ts               # redireciona quem não tem sessão para /login
tests/                   # Vitest
```

## Rodando localmente

Requisitos: Node.js 20.19+ e um PostgreSQL. Sem Postgres instalado, use o banco local do próprio Prisma.

```bash
npm install
cp .env.example .env

# Opção A: banco local do Prisma (sem Docker). Copie a URL impressa para DATABASE_URL e DIRECT_URL.
npx prisma dev -n fleetprofit -d

# Opção B: use as URLs do Supabase/Neon (veja abaixo).

npx auth secret          # gera AUTH_SECRET (ou: openssl rand -base64 32)
npm run db:migrate       # cria as tabelas
npm run db:seed          # popula com dados de demonstração (inclui manutenção)
# Banco já semeado antes do módulo de manutenção? Complete só a manutenção:
# npx tsx prisma/seed-maintenance.ts
# npx tsx prisma/seed-cards.ts   (cartões de crédito e faturas)
npm run dev              # http://localhost:3000
```

Logins criados pelo seed:

| E-mail | Senha | Papel |
|---|---|---|
| owner@fleetprofit.us | FleetProfit2026! | Owner (acesso total) |
| dispatch@fleetprofit.us | FleetProfit2026! | Dispatcher (sem financeiro) |

O e-mail e a senha do owner podem ser trocados em `SEED_ADMIN_EMAIL` e `SEED_ADMIN_PASSWORD`. O seed é idempotente: rodar de novo apaga e recria a empresa de demonstração.

## Variáveis de ambiente

| Variável | Para que serve |
|---|---|
| `DATABASE_URL` | Conexão usada pelo app em runtime. Use a URL **com pooler**. |
| `DIRECT_URL` | Conexão usada pela CLI (migrate, seed, studio). Use a URL **sem pooler** (ou session pooler). |
| `AUTH_SECRET` | Chave que assina o cookie de sessão. Obrigatória em produção. |
| `AUTH_TRUST_HOST` | `true` localmente ou atrás de proxy. Na Vercel é detectado automaticamente. |
| `ALLOW_SIGNUP` | `true` libera a tela `/register` para criar novas empresas. Use `false` se o sistema for só da sua transportadora. |
| `OPENROUTESERVICE_API_KEY` | Opcional. Ativa o roteamento de caminhão pesado (driving-hgv). Sem ela, usa o OSRM. |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | Credenciais do owner criado pelo seed. |

### Supabase

1. Crie um projeto em supabase.com e anote a senha do banco.
2. Em **Connect → ORMs / Connection string**:
   - `DATABASE_URL` = **Transaction pooler** (porta `6543`).
   - `DIRECT_URL` = **Session pooler** (porta `5432`). A conexão direta do Supabase é só IPv6; o session pooler funciona em qualquer rede.
3. Adicione `?sslmode=require` ao final das duas URLs.

### Neon

1. Crie um projeto em neon.tech.
2. Em **Connection Details**:
   - `DATABASE_URL` = string com **Connection pooling** ligado (host contém `-pooler`).
   - `DIRECT_URL` = a mesma string com pooling desligado.
3. Mantenha `?sslmode=require`.

## Mapa, autocomplete e cálculo de milhas

| Serviço | Uso | Chave |
|---|---|---|
| [Photon](https://photon.komoot.io) (komoot, dados OSM) | Autocomplete de cidades, endereços e CEPs dos EUA, chamado direto do navegador | Não precisa |
| Base local GeoNames (`src/data/us-cities.json`) | Fallback do autocomplete quando o Photon não responde (rede bloqueada, instabilidade). 7.500 cidades com 5 mil+ habitantes e os principais portos | Não precisa |
| [OpenRouteService](https://openrouteservice.org) `driving-hgv` | Milhas e tempo de direção com rota de **caminhão pesado** | `OPENROUTESERVICE_API_KEY` (plano gratuito: 2.000 rotas/dia) |
| [OSRM](https://project-osrm.org) público | Fallback automático sem chave (perfil carro) | Não precisa |
| Tiles do OpenStreetMap + Leaflet | Mapa interativo | Não precisa |

- O cálculo de rota roda no servidor em `/api/route-distance` (sem CORS e sem expor a chave), com cache em memória.
- Os dias de viagem passam a sair do tempo de direção com o limite de 11 h/dia do HOS. Editar as milhas manualmente volta ao cálculo por milhas/dia.
- Cada carga salva guarda as coordenadas, os rótulos e o tempo de direção, então o mapa reaparece ao abrir a carga em **Cargas**.
- O OSRM público e o Photon são serviços comunitários sem SLA. Para uso intenso em produção, configure a chave do OpenRouteService.
- Para atualizar a base de cidades: `node scripts/build-us-cities.mjs cities5000.txt` (instruções no próprio script). Dados GeoNames sob licença CC BY 4.0.

## Deploy na Vercel

1. Suba o projeto para um repositório Git (GitHub, GitLab ou Bitbucket).
2. Na Vercel: **Add New → Project**, importe o repositório. O framework Next.js é detectado sozinho.
3. Em **Settings → Environment Variables**, cadastre `DATABASE_URL`, `DIRECT_URL`, `AUTH_SECRET` e `ALLOW_SIGNUP`.
4. Aplique as migrações no banco de produção. Escolha uma opção:
   - **Manual (recomendado no início):** na sua máquina, com o `.env` apontando para produção, rode `npm run db:deploy` e, se quiser dados de demonstração, `npm run db:seed`.
   - **Automático:** em **Settings → Build & Deployment → Build Command**, use `npm run db:deploy && npm run build`.
5. Faça o deploy. O `postinstall` gera o Prisma Client e o `build` compila o app.
6. Abra a URL da Vercel e entre com o owner (ou crie a empresa em `/register`, se `ALLOW_SIGNUP=true`).

Para usar no celular, abra a URL no navegador e use **Adicionar à tela de início**.

## Regras de negócio importantes

- **Snapshot da carga.** A rota grava MPG, diesel, custos calculados e semáforo do momento da simulação. Alterar cadastros depois não muda o histórico.
- **Cálculo no servidor.** O navegador calcula em tempo real, mas ao fechar a carga o servidor recalcula com os cadastros atuais; o valor gravado nunca vem do cliente.
- **Rateio de custos fixos.** Por dia: `(fixos do caminhão + trailer) ÷ dias operacionais × dias da viagem`. Por milha: `÷ milhas esperadas no mês × milhas da viagem`. Configurável em Configurações.
- **O que a carga lança no financeiro.** Receita do frete e custos diretos (diesel, motorista, pedágio, porto, lumper, detention, escolta, dispatch, factoring). O rateio dos fixos e a reserva de manutenção **não** são lançados, para não contar duas vezes: os fixos entram pelos custos recorrentes e a manutenção pelos reparos reais.
- **Competência.** O DRE e o dashboard consideram a data de competência (`date`). A data de caixa fica em `paidAt`.
- **Overhead.** Lançamento sem caminhão é despesa geral. Entra no consolidado, mas não é rateado no ranking por caminhão.
- **Itens anuais.** IRP, UCR e Form 2290 são digitados em valor anual no caminhão e guardados como mensal (÷ 12) para o rateio.

## Scripts

| Comando | Ação |
|---|---|
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` / `npm start` | Build e servidor de produção |
| `npm test` | Testes (motor de cálculo, DRE, períodos, paridade das traduções) |
| `npm run typecheck` / `npm run lint` | Tipos e lint |
| `npm run db:migrate` | Cria/aplica migração em desenvolvimento |
| `npm run db:deploy` | Aplica migrações em produção |
| `npm run db:seed` | Dados de demonstração |
| `npm run db:studio` | Prisma Studio |

## Próximos passos sugeridos

- Gestão de usuários pela interface (hoje usuários extras são criados no banco ou pelo seed).
- Relatório IFTA por estado a partir dos galões e milhas.
- Importação de preço de diesel da API da EIA.
- Limite de tentativas de login (rate limiting) antes de abrir o sistema para a internet.
