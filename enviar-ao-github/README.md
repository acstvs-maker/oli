# Oli

App de finanças pessoais para iPhone (PWA). Funciona sem internet e guarda os dados só no aparelho. Segue sozinho o modo claro ou escuro do iPhone.

## Como o projeto está organizado

| Arquivo | O que é |
|---|---|
| `index.html` | A página do app |
| `styles.css` | Cores, fontes e layout. Todas as cores ficam no topo, com a versão do modo escuro logo abaixo |

| `js/app.js` | As telas e os botões |
| `js/logic.js` | As regras: parcelas, quinzenas, totais, dicas, texto do WhatsApp |
| `js/util.js` | Datas, meses e formato de dinheiro (R$ 1.234,56) |
| `js/storage.js` | Onde os dados são salvos (localStorage do iPhone) |
| `js/icons.js` | Ícones |
| `sw.js` | Faz o app abrir sem internet |
| `manifest.json` e `icons/` | Nome e ícone na tela de início |
| `tests/` | Testes da lógica (abrir `tests/index.html` num servidor local) |
| `dados-iniciais.json` | **Seus dados. Fica fora do GitHub** (está no `.gitignore`) |

Os valores são guardados em centavos (números inteiros) para não ter erro de arredondamento.

## Backup

Os dados ficam só no iPhone, dentro do app instalado. Para não perder nada:

1. Na Oli, vá em **Mais › Backup › Exportar backup**.
2. Na folha de compartilhar do iPhone, escolha **Salvar em Arquivos › iCloud Drive** (ou mande para você mesma no WhatsApp).
3. A Oli avisa na tela Início quando o último backup passar de 30 dias.

Para restaurar: **Mais › Backup › Escolher arquivo** e selecione o arquivo `oli-backup-....json`.

Também dá para exportar CSV (do mês ou de todos os meses) para abrir no Excel.

## Atenção

- Use sempre a Oli pelo ícone na tela de início. Os dados do Safari ficam separados dos dados do app instalado.
- Nunca envie `dados-iniciais.json` nem arquivos de backup para o GitHub: o repositório é público.

Passo a passo de publicação e atualização: veja `COMO-PUBLICAR.md`.
