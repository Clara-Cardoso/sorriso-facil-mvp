# Sorriso Fácil — MVP de Agendamento Odontológico

Projeto acadêmico de **ECOT11A — Laboratório de Engenharia de Software I (UNIFEI)**.  
**Autora:** Clara Cardoso Borém Guimarães (Matrícula: 2022000350)  
**Professor:** Edvard Martins de Oliveira  

- **Aplicação Online (GitHub Pages):** https://clara-cardoso.github.io/sorriso-facil-mvp/
- **Repositório Oficial (GitHub):** https://github.com/Clara-Cardoso/sorriso-facil-mvp

## Objetivo
Permitir a visualização pública de especialidades, dentistas e horários; cadastro e login de pacientes com reserva temporária de horário; agendamento, remarcação, cancelamento e gerenciamento de perfil (incluindo exclusão LGPD); e painel administrativo da recepção com visão diária/semanal e bloqueio de horários.

## Tecnologias
HTML5, CSS3 e JavaScript puro (ES6+), utilizando **Web Crypto API (PBKDF2)** e `localStorage` no navegador, sem dependências externas.

## Executar localmente

**Opção recomendada (VS Code):**
1. Abra a pasta do projeto no Visual Studio Code.
2. Instale a extensão **Live Server** (Ritwick Dey).
3. Clique com o botão direito em `index.html` e escolha **Open with Live Server**.

**Alternativa via terminal (Python):**
1. Abra um terminal na pasta do projeto e execute `python -m http.server 8000`.
2. Acesse `http://localhost:8000` no navegador.

> O cadastro utiliza `crypto.subtle` (Web Crypto), que requer contexto seguro (`localhost` ou HTTPS no GitHub Pages).

## Como testar
1. **Navegação e reserva temporária (`RU01` / `RNF03`):** Em **Agendar**, escolha especialidade, dentista, data futura (exceto domingo) e clique em um horário. O horário ficará reservado temporariamente por 5 minutos enquanto o diálogo de login/cadastro estiver aberto.
2. **Cadastro com validação (`RU02` / `RNF04` / `RE01`):** Selecione **Criar conta**, preencha nome, **CPF fictício válido**, e-mail, senha (mín. 6 caracteres) e marque o termo de consentimento.
3. **Gerenciamento pelo paciente (`RU03` / `RN01`):** Em **Minhas consultas**, teste **Remarcar** e **Cancelar** (permitidos apenas com antecedência igual ou superior a 24 horas).
4. **Perfil e exclusão LGPD (`RE01`):** Em **Meu perfil**, altere o nome ou a senha e, se desejar testar o direito ao esquecimento, utilize **Excluir minha conta e dados (LGPD)**.
5. **Painel interno e sessão (`RU04` / `RF02` / `RNF06` / `RNF08`):** Saia da conta e entre com `recepcao@demo.local` e senha `Demo123!`. Alterne entre **Agenda diária** e **Agenda semanal**, atualize o status das consultas (badges coloridas) e bloqueie horários informando o motivo. A sessão interna expira automaticamente após 30 minutos de inatividade.

## Publicar no GitHub Pages
1. Envie `index.html`, `style.css`, `app.js` e `README.md` para a raiz de um repositório no GitHub.
2. Acesse **Settings → Pages**.
3. Em **Build and deployment**, selecione **Deploy from a branch**, branch `main`, pasta `/ (root)` e clique em **Save**.
4. Acesse o link HTTPS gerado pelo GitHub Pages.

## Funcionalidades implementadas no MVP
- Consulta pública de especialidades, dentistas e horários livres (`RU01` / `RN02`).
- Reserva temporária de horário por 5 minutos durante o fluxo de autenticação (`RNF03`).
- Cadastro e autenticação local de pacientes com hash PBKDF2 (`RU02` / `RNF02`).
- Validação de CPF e alertas visuais de erro (`RNF04`).
- Agendamento, remarcação e cancelamento com trava de antecedência de 24h (`RF01` / `RU03` / `RN01`).
- Edição de perfil do paciente e exclusão definitiva de conta e dados (`RE01` — LGPD).
- Painel da recepção com visualização diária e semanal, atualização de status com cores distintas (`RNF08`), bloqueio de horários com motivo (`RU04` / `RF02`) e expiração de sessão em 30 minutos (`RNF06`).

## Limitações da prova de conceito
Este MVP utiliza armazenamento local (`localStorage`) apenas no navegador em execução, não possuindo sincronização multiusuário em servidor remoto, banco de dados relacional centralizado ou SLA de disponibilidade (`RNF07`). Utilize apenas dados fictícios nos testes.

**Aplicação Online (GitHub Pages):** https://clara-cardoso.github.io/sorriso-facil-mvp/
