import { Link } from "react-router-dom";
import { PublicShell } from "@/components/public/PublicShell";
import { VENUE } from "@/lib/venue";

const UPDATED = "5 de novembro de 2026";

function Doc({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <article className="surface rounded-[26px] p-5 text-[14.5px] leading-relaxed sm:p-7">
      <h1 className="font-display text-[30px] leading-tight">{title}</h1>
      <p className="mt-1 text-[12.5px] text-muted-foreground">Atualizado em {UPDATED}</p>
      <div className="legal mt-5 space-y-4 [&_h2]:mt-6 [&_h2]:text-[16px] [&_h2]:font-bold [&_li]:ml-4 [&_li]:list-disc [&_ul]:space-y-1">{children}</div>
      <p className="mt-8 border-t border-border pt-4 text-[13px] text-muted-foreground">
        {VENUE.legalName} · CNPJ {VENUE.cnpj} · {VENUE.address}, {VENUE.district}, {VENUE.city}/{VENUE.state} · WhatsApp {VENUE.whatsappLabel}
      </p>
      <p className="mt-3 text-[13px]">
        <Link to="/privacidade" className="font-semibold text-gold-soft">Privacidade</Link>
        <span className="mx-2 text-muted-foreground">·</span>
        <Link to="/termos" className="font-semibold text-gold-soft">Termos de uso</Link>
        <span className="mx-2 text-muted-foreground">·</span>
        <Link to="/" className="font-semibold text-gold-soft">Início</Link>
      </p>
    </article>
  );
}

export function PrivacyPage() {
  return (
    <PublicShell subtitle="Privacidade">
      <Doc title="Política de Privacidade">
        <p>
          Esta política explica como o {VENUE.name} ({VENUE.legalName}, CNPJ {VENUE.cnpj}) trata os dados pessoais de quem
          reserva pelo site, assina contrato e paga pelo link do contrato, de acordo com a Lei Geral de Proteção de Dados (Lei 13.709/2018).
        </p>
        <h2>Quais dados coletamos</h2>
        <ul>
          <li>Dados de cadastro: nome completo, CPF, telefone/WhatsApp, e-mail e endereço (com CEP).</li>
          <li>Dados da reserva: data, horário, adicionais escolhidos, valores e situação do pagamento.</li>
          <li>Assinatura do contrato: a rubrica desenhada, data, hora e endereço IP no momento da assinatura.</li>
          <li>Comprovantes de pagamento enviados por você (imagem ou PDF).</li>
          <li>Métricas anônimas de visita ao site (veja abaixo).</li>
        </ul>
        <h2>Para que usamos</h2>
        <ul>
          <li>Reservar a data, gerar e registrar o contrato de locação e controlar sinal e restante.</li>
          <li>Conferir os comprovantes de pagamento. Para isso, o arquivo é lido por um serviço de inteligência artificial (OpenAI) apenas para extrair valor, data, recebedor e código da transação; não usamos o arquivo para outra finalidade.</li>
          <li>Falar com você sobre a reserva (WhatsApp ou e-mail) e emitir os relatórios exigidos pela contabilidade.</li>
        </ul>
        <p>A base legal é a execução do contrato e o cumprimento de obrigações legais e fiscais. Não vendemos seus dados e não usamos para publicidade.</p>
        <h2>Com quem compartilhamos</h2>
        <ul>
          <li>Provedores que hospedam o sistema e guardam os dados com segurança (Supabase e Vercel).</li>
          <li>OpenAI, somente para a leitura do comprovante, quando você envia um.</li>
          <li>Contador e autoridades, quando a lei exigir.</li>
        </ul>
        <h2>Métricas de visita do site</h2>
        <p>
          Para saber quantas pessoas visitam o site, de onde vêm (por exemplo, o link da bio do Instagram) e em que etapa da reserva desistem,
          o site guarda no seu navegador um código aleatório e registra as páginas e etapas abertas, o tipo de aparelho e a origem do acesso.
          Esse registro não inclui nome, CPF, telefone, e-mail nem o que você digita nos campos, não usa cookies de terceiros e não é
          compartilhado com empresas de publicidade. Fica guardado por até 13 meses. Você pode apagá-lo limpando os dados do site no seu navegador.
        </p>
        <h2>Uso de contas Google (equipe do espaço)</h2>
        <p>
          O painel interno pode ser conectado à conta Google da equipe do {VENUE.name} para manter uma agenda própria
          ("Espaço Maljj — Reservas") com as reservas e guardar cópias de segurança numa pasta própria do Google Drive.
          O sistema só acessa a agenda e os arquivos que ele mesmo cria; não lê outros eventos, e-mails ou arquivos da conta.
          O uso e a transferência de informações recebidas das APIs do Google seguem a{" "}
          <a className="font-semibold text-gold-soft" href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">Política de Dados do Usuário dos Serviços de API do Google</a>,
          incluindo os requisitos de Uso Limitado. A conexão pode ser desfeita a qualquer momento no painel ou em myaccount.google.com/permissions.
        </p>
        <h2>Por quanto tempo guardamos</h2>
        <p>
          Enquanto durar a relação de locação e pelo prazo exigido pela legislação fiscal e civil (em geral, até 5 anos após o evento).
          Depois disso, os dados são apagados ou anonimizados.
        </p>
        <h2>Seus direitos</h2>
        <p>
          Você pode pedir confirmação de tratamento, acesso, correção, portabilidade e exclusão dos seus dados (quando não houver obrigação
          legal de guardar), além de informações sobre compartilhamento. É só falar com a gente pelo WhatsApp {VENUE.whatsappLabel}.
        </p>
        <h2>Segurança</h2>
        <p>Os dados ficam em servidores com acesso restrito à equipe do espaço, conexão criptografada (https) e cópias de segurança periódicas.</p>
      </Doc>
    </PublicShell>
  );
}

export function TermsPage() {
  return (
    <PublicShell subtitle="Termos de uso">
      <Doc title="Termos de Uso">
        <p>Estes termos valem para o uso do site e do link do contrato do {VENUE.name}. As condições da locação estão no contrato assinado por você, que prevalece sobre este texto.</p>
        <h2>Reserva online</h2>
        <ul>
          <li>Ao concluir a reserva, a data fica como pré-reserva pelo prazo informado na tela. A reserva só é confirmada com o pagamento do sinal.</li>
          <li>Se o sinal não for pago no prazo, a pré-reserva expira e a data volta a ficar livre.</li>
          <li>Os valores, horários, adicionais e regras do espaço são os mostrados no site e no contrato no momento da reserva.</li>
        </ul>
        <h2>Contrato e assinatura eletrônica</h2>
        <ul>
          <li>O contrato é assinado no próprio site com a sua rubrica. Registramos data, hora e endereço IP como comprovação.</li>
          <li>Você pode baixar o contrato em PDF a qualquer momento pelo mesmo link.</li>
          <li>O link do contrato é pessoal: não compartilhe com outras pessoas.</li>
        </ul>
        <h2>Pagamentos</h2>
        <ul>
          <li>O pagamento é feito por Pix para a chave informada na tela de pagamento ou em dinheiro, combinado pelo WhatsApp.</li>
          <li>O comprovante enviado é conferido pela equipe; o pagamento só conta depois de confirmado.</li>
          <li>Cancelamento, troca de data e devolução seguem exatamente o que está no contrato.</li>
        </ul>
        <h2>Responsabilidades</h2>
        <p>Você se compromete a informar dados verdadeiros. O site pode passar por manutenção; em caso de dúvida sobre uma reserva, vale o que estiver registrado no contrato e no atendimento pelo WhatsApp.</p>
        <h2>Contato</h2>
        <p>WhatsApp {VENUE.whatsappLabel} · Instagram @{VENUE.instagram}.</p>
      </Doc>
    </PublicShell>
  );
}
