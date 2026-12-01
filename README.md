# Pegarecibo

Que lesse um recibo enviado pelo WhatsApp, que pode ser uma foto ou um arquivo PDF, entendesse esse recibo e jogasse pra uma planilha de forma automática pra mim.


## Prompts usados para criar este app

1. Que lesse um recibo enviado pelo WhatsApp, que pode ser uma foto ou um arquivo PDF, entendesse esse recibo e jogasse pra uma planilha de forma automática pra mim.
2. Resposta à pergunta “Para qual planilha os recibos devem ir?”: Google Sheets
3. O connector do whatsapp está com problemas, vamos seguir com a planilha dentro do app, exportável para excel.
4. Vamos usar o Telegram no lugar do WhatsApp por agora.
5. Não quero usar o muitto_bot. Criei outro bot só para essa aplicação e já tenho a chave aqui.
6. Use Google Login
7. Quero ter uma opção para visualizar o recibo original e outra para editar os dados ou excluir.
8. Se o usuário perguntar alguma coisa via Telegram, o agente deve responder, com acesso aos dados da planilha. Ex: pedir os dados de um recibo, pedir somatória de determinadas datas ou categorias ou pedir para gerar a planilha em Excel ou PDF.
9. Permita que eu insira projetos e/ou centro de custo em cada entrada.
10. Quando o gasto for em moeda estrangeira, crie uma coluna extra convertendo para R$. use a taxa de câmbio do dia.
11. Insira tb uma coluna de moeda na planilha.
12. Eu editei os antigos, mas não apareceu o valor convertido, nem a coluna do valor em R$. Corrija isso e converta todos os itens antigos.
13. No primeiro uso do usuário via Telegram, mande o link para ele criar ou conectar sua conta ao bot.
14. Adicione o readme do projeto todos os prompts usados para criar este app.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://pegarecibo.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/e945b7ff-38f2-421a-a0c4-f330c491c023).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
