-- Modelo de contrato 2027 (texto do contrato-maljj-2027.pdf da proprietária) + Anexo I (arte de estrutura).
-- Marcação: "# " título, "## " cláusula, "- " item de lista; {{VARIAVEIS}} são preenchidas pelo sistema.
insert into public.contract_templates (name, active, body) values ('Contrato 2027', true, $tpl$# CONTRATO DE LOCAÇÃO DE ESPAÇO PARA EVENTO
Contrato nº {{NUMERO_CONTRATO}}

LOCADORA: Espaço MALJJ LTDA, CNPJ nº 46.941.905/0001-67, com sede à Rua Pão de Açúcar, nº 70, Botafogo, Justinópolis – Ribeirão das Neves/MG, CEP 33.902-320.

LOCATÁRIO(A): {{NOME_CLIENTE}}, CPF {{CPF_CLIENTE}}, telefone {{TELEFONE_CLIENTE}}, e-mail {{EMAIL_CLIENTE}}, endereço {{ENDERECO_CLIENTE}}.

DATA DO EVENTO: {{DATA_EVENTO}}.

HORÁRIO CONTRATADO (12 horas): {{HORARIO_EVENTO}}.

## 1. OBJETO DA LOCAÇÃO
O espaço será disponibilizado conforme lista de itens constantes no Anexo I, que integra este contrato.

1.1 A capacidade máxima permitida no espaço é de {{CAPACIDADE}} convidados. O descumprimento deste limite acarretará multa de 10% (dez por cento) do valor total da locação, sem prejuízo de outras responsabilidades.

## 2. DOS VALORES E FORMAS DE PAGAMENTO
Os valores da locação são: segunda a sexta-feira {{PRECO_SEMANA}}; sábados, domingos e feriados {{PRECO_FIM_DE_SEMANA}}; taxa de gás opcional {{PRECO_GAS}}. Taxa de gás contratada: {{GAS}}.

2.1 DO FLIPERAMA ADICIONAL: O(A) LOCATÁRIO(A) poderá optar pela utilização do fliperama disponibilizado no espaço, mediante pagamento adicional de {{PRECO_FLIPERAMA}}, valor que será acrescido ao total da locação. Opção de contratação: {{FLIPERAMA}}.

2.2 A reserva da data somente será confirmada mediante pagamento de {{PERCENTUAL_SINAL}} do valor total, a ser realizado via Pix para a chave do CNPJ {{PIX_CHAVE}} da pessoa jurídica {{PIX_TITULAR}}, instituição {{PIX_BANCO}}.

2.3 O não pagamento do valor restante até a data estipulada acarretará o cancelamento automático da reserva, com perda integral do valor da entrada.

2.4 Valores desta locação: locação {{VALOR_LOCACAO}}; adicionais {{VALOR_ADICIONAIS}}; valor total {{VALOR_TOTAL}}; entrada ({{PERCENTUAL_SINAL}}) {{VALOR_SINAL}}; restante {{VALOR_RESTANTE}}, a ser pago até {{PRAZO_RESTANTE}}.

## 3. POLÍTICA DE CANCELAMENTO
Em caso de cancelamento por qualquer motivo, não haverá devolução da entrada de {{PERCENTUAL_SINAL}}, uma vez que a data é bloqueada e fica indisponível para outras locações.

3.1 Também não será permitida a transferência da reserva para outra data, salvo se houver acordo prévio e expresso entre as partes.

## 4. REGRAS DE USO DO ESPAÇO
O(A) LOCATÁRIO(A) compromete-se a utilizar o espaço com responsabilidade, preservando todas as instalações, móveis e itens disponibilizados. Responde integralmente por qualquer dano causado por si, por seus convidados ou por seus fornecedores durante o período de locação.

4.1 Os prestadores de serviço devem retirar seus materiais dentro do horário contratado, com tolerância máxima de 15 minutos. Não é permitida a permanência no local após o horário final do evento.

4.2 O espaço será entregue limpo e deverá ser devolvido nas mesmas condições.

## 5. DAS RESPONSABILIDADES
A LOCADORA não se responsabiliza por objetos pessoais, bens ou equipamentos pertencentes ao(à) LOCATÁRIO(A), convidados ou terceiros.

## 6. DAS DISPOSIÇÕES FINAIS
6.1 O(A) LOCATÁRIO(A) declara estar ciente e de pleno acordo com todos os anexos que acompanham este contrato, especialmente aqueles que descrevem os itens disponibilizados no espaço e as regras de utilização, os quais passam a integrar o presente instrumento para todos os fins.

6.2 A LOCADORA não se responsabiliza por eventuais interrupções de energia elétrica ocasionadas pela CEMIG, por se tratar de fato alheio à sua vontade e controle.

6.3 O contrato é firmado em caráter particular, obrigando as partes e seus sucessores. Para dirimir quaisquer controvérsias, as partes elegem o foro da Comarca de Ribeirão das Neves/MG.

Ribeirão das Neves/MG, {{DATA_ASSINATURA}}.

# ANEXO I – ITENS DISPONIBILIZADOS NO ESPAÇO
Espaço amplo com 360 m² e capacidade máxima de {{CAPACIDADE}} pessoas, com 12 horas de evento. A estrutura contém:
- Piscina aquecida
- Playground de 3 andares (brinquedão Kidplay)
- 25 jogos de mesas
- Fraldário
- Ventilador
- Som
- TV
- YouTube Premium
- Bebedouro (água gelada)
- Cervejeira 537 L
- Freezer
- Fogão industrial 4 bocas (não inclui gás)
- Churrasqueira com 2 grelhas
- Wi-Fi
- Pergolado de madeira
- Salão de 170 m²
- Telhado retrátil
- Banheiros feminino, masculino e com acessibilidade (cadeirante)
- Alvará de funcionamento
- Alvará do Corpo de Bombeiros – AVCB (com placas de sinalização e extintores)$tpl$);
