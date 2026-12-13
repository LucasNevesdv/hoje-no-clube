# Retratos fictícios v1

25 ilustrações originais produzidas para FUTEBAS com a ferramenta integrada `image_gen` em 13/12/2026. São personagens fictícios, sem associação à aparência real dos atletas do catálogo. Camisa neutra, cabeça/ombros, luz suave e fundo comuns; rostos, cabelos, barbas e tons de pele variados.

Os arquivos `v1/01.webp` a `v1/25.webp` são 320 × 320, totalizando 259.036 bytes. O jogo usa somente esses arquivos locais. Não precisa dos originais da ferramenta nem de API/serviço de imagem.

O contrato de identidade está em `frontend/src/features/player-portrait/portrait-identity.ts`: FNV-1a de 32 bits sobre as unidades UTF-16 de `occurrenceId`, índice módulo 25, IDs fixos 01–25. Não reordenar IDs nem alterar esse cálculo para aumentar o acervo: planejar uma versão compatível. Nome, clube, save e ordem não participam do cálculo. Colisões são naturais.

O registro `playerPhotos` no mesmo arquivo é o único ponto de associação para futuras fotos individuais. Hoje está vazio. Uma foto associada prevalece; em caso de erro, o componente volta ao avatar daquele ID e lembra a URL defeituosa durante a sessão da página. Não há persistência no save ou em localStorage. Fixtures de foto ficam somente em `frontend/tests/fixtures/`.

Prompts e origem de geração: `docs/entregas/evidencias/TASK-018.1/generation.json`. Hashes dos originais e WebP: `assets.json` no mesmo diretório. Prancha: `portraits-contact-sheet.png`. `frontend/scripts/prepare-portraits.mjs` empacota os originais locais registrados usando Chromium (redução uniforme e compressão WebP; sem redesenho). Os originais foram preservados no diretório da ferramenta; em outro computador basta usar os WebP versionados.
