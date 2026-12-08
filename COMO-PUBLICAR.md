# Como publicar e instalar a Oli

Tudo pelo navegador do Mac, sem instalar programas.

## 1. Criar a conta no GitHub (se ainda não tiver)

1. Abra **github.com** e clique em **Sign up**.
2. Informe e-mail, senha e um nome de usuário. O nome de usuário vai aparecer no link do app (`seunome.github.io`), então escolha algo simples.
3. Confirme o código que chega no seu e-mail.

## 2. Criar o repositório

1. Já logada, clique no **+** (canto superior direito) › **New repository**.
2. Em **Repository name**, escreva `oli`.
3. Deixe marcado **Public** (o GitHub Pages gratuito exige isso). Não marque mais nada.
4. Clique em **Create repository**.

## 3. Enviar os arquivos (sem os seus dados)

1. Na página do repositório recém-criado, clique no link **uploading an existing file**.
2. No Finder, abra a pasta do projeto e selecione tudo (**Cmd + A**).
3. **Tire o `dados-iniciais.json` da seleção**: segure **Cmd** e clique nele uma vez. Ele deve ficar sem destaque.
4. Arraste os itens selecionados para a página do GitHub (as pastas `js`, `icons` e `tests` vão junto).
5. Espere terminar de carregar e clique no botão verde **Commit changes**.
6. **Confira** a lista de arquivos do repositório: não pode aparecer `dados-iniciais.json` nem nenhum `oli-backup-...json`.
   Se aparecer por engano, o mais seguro é apagar o repositório inteiro (**Settings › Danger Zone › Delete this repository**) e começar de novo, porque o GitHub guarda o histórico.

## 4. Ligar o GitHub Pages

1. No repositório, clique em **Settings** › **Pages** (menu da esquerda).
2. Em **Source**, escolha **Deploy from a branch**. Em **Branch**, escolha **main** e **/ (root)**. Clique em **Save**.
3. Espere 1 ou 2 minutos e recarregue a página. Vai aparecer o link do app, algo como `https://seunome.github.io/oli/`.
4. **Conferência de segurança**: abra `https://seunome.github.io/oli/dados-iniciais.json`. Tem que aparecer **404** (página não encontrada).

## 5. Instalar no iPhone

1. No iPhone, abra o link **no Safari** (tem que ser o Safari).
2. Toque no botão **Compartilhar** (quadrado com seta para cima) › **Adicionar à Tela de Início** › **Adicionar**.
3. A partir de agora, abra a Oli **sempre pelo ícone**. Os dados do app instalado ficam separados dos dados do Safari.

## 6. Passar os seus dados para o iPhone

Escolha um jeito para levar o `dados-iniciais.json` do Mac para o iPhone:

- **AirDrop**: clique com o botão direito no arquivo › Compartilhar › AirDrop › seu iPhone. Ele vai para o app Arquivos.
- **iCloud Drive**: arraste o arquivo para a pasta iCloud Drive no Finder.
- **WhatsApp**: mande o arquivo para você mesma. No iPhone, abra o arquivo › Compartilhar › **Salvar em Arquivos**.

Depois, abra a Oli pelo ícone e toque em **Importar arquivo de dados** › escolha o `dados-iniciais.json`.

Pronto! Em seguida faça o primeiro backup: **Mais › Backup › Exportar backup** › Salvar em Arquivos.

## 7. Atualizar o app no futuro (sem perder dados)

Seus dados ficam no iPhone, não nos arquivos do GitHub. Atualizar o app não apaga nada.

1. Antes de uma mudança grande, faça um backup na Oli (por garantia).
2. No repositório do GitHub, clique em **Add file › Upload files**.
3. Arraste os arquivos que mudaram (arquivos com o mesmo nome são substituídos). Se mudou algo dentro de `js`, arraste a pasta `js` inteira.
4. Clique em **Commit changes** e espere 1 ou 2 minutos.
5. No iPhone, feche a Oli de vez (deslize para cima na tela de apps abertos) e abra de novo. Se ainda aparecer a versão antiga, feche e abra mais uma vez.

**Nunca faça isso:**
- Remover o ícone da Oli da tela de início: isso apaga os dados do app. Se precisar, exporte um backup antes.
- Mudar o nome do repositório: o link muda e o iPhone trata como outro app, vazio.
