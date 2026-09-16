import { LEGAL_ENTITY } from "@/features/marketing/legal-entity";
import { LegalH, LegalP } from "@/features/marketing/legal-page";
import { LEGAL_REVIEW_BANNER } from "@/features/marketing/legal-i18n";

const e = LEGAL_ENTITY;

export function TermosEn() {
  return (
    <>
      <LegalP>
        <em>{LEGAL_REVIEW_BANNER.en}</em>
      </LegalP>
      <LegalP>
        These terms govern use of {e.product} ({e.site}), operated by {e.operator} (tax id {e.taxId}).
        Creating an account or using the service means you agree to this text.
      </LegalP>
      <LegalH>1. What chatzen is</LegalH>
      <LegalP>
        chatzen is business inbox software for WhatsApp (and associated official channels), with
        calendar, team and an AI assistant we operate. The assistant replies to people who wrote,
        books, confirms, reminds and hands off — it is not a mass-blast tool. We do not sell Meta's
        WhatsApp and we do not replace your contract with Meta.
      </LegalP>
      <LegalH>2. Account, workspace and AI</LegalH>
      <LegalP>
        Each company uses an isolated workspace. You are responsible for credentials, invited members
        and content sent to customers, and for what you configure (services, hours, AI copy) and what
        the assistant sends in the company's name. chatzen does not review every chat.
      </LegalP>
      <LegalH>3. Use we do not accept</LegalH>
      <LegalP>
        Do not use chatzen for scams, phishing, fake billing or misleading offers; illegal gambling;
        cold blast to people who did not write or book with you; or unlawful content. Confirmation,
        reminder and follow-up of people who already spoke or booked are part of the service. Meta
        Commerce and Business rules also apply on official channels. A ban there is not a chatzen
        failure.
      </LegalP>
      <LegalP>
        Serious breach may suspend or close the account without notice. We may notify partners or
        Meta if a channel is at risk. Valid legal orders or serious crime indications: we deliver
        what the law requires.
      </LegalP>
      <LegalH>4. Plans, payment and guarantee</LegalH>
      <LegalP>
        Prices and features are those shown at checkout. The subscription is recurring, billed by
        Stripe. Cancel in the account. The first month may be refunded if you ask within 7 days —
        not if the account is closed for prohibited use. Meta conversation fees on the WABA are not
        refunded by chatzen.
      </LegalP>
      <LegalH>5. Official WhatsApp, QR and third parties</LegalH>
      <LegalP>
        Official connection uses Meta's API through a partner. QR uses our own infrastructure and
        carries restriction risk from Meta — the product warns about that. AI is processed by
        specialized providers as part of the service.
      </LegalP>
      <LegalH>6–9. Availability, IP, limitation, venue</LegalH>
      <LegalP>
        We aim for continuous operation without guaranteeing absence of internet, Meta, AI or
        subprocessor failures. Software and the chatzen brand are ours or licensors'; conversation
        content stays yours. As far as Brazilian law allows, we are not liable for lost profits,
        no-shows or Meta blocking the number. Liability, when it exists, is limited to amounts paid
        to chatzen in the 3 months before the fact. Brazilian law applies. Questions: {e.email}.
      </LegalP>
    </>
  );
}

export function TermosEs() {
  return (
    <>
      <LegalP>
        <em>{LEGAL_REVIEW_BANNER.es}</em>
      </LegalP>
      <LegalP>
        Estos términos rigen el uso de {e.product} ({e.site}), operada por {e.operator} (CNPJ{" "}
        {e.taxId}). Crear una cuenta o usar el servicio implica aceptar este texto.
      </LegalP>
      <LegalH>1. Qué es chatzen</LegalH>
      <LegalP>
        chatzen es software de atención comercial por WhatsApp (y canales oficiales asociados), con
        agenda, equipo y una asistente de IA que operamos. Ella responde a quien escribió, agenda,
        confirma, recuerda y transfiere — no es herramienta de disparo masivo. No vendemos el
        WhatsApp de Meta ni reemplazamos el contrato de ustedes con Meta.
      </LegalP>
      <LegalH>2. Cuenta, workspace e IA</LegalH>
      <LegalP>
        Cada empresa usa un workspace aislado. Ustedes responden por las credenciales, los miembros
        que invitan y el contenido enviado a los clientes, y por lo que configuran y lo que la
        asistente envía a nombre de la empresa. chatzen no revisa cada chat.
      </LegalP>
      <LegalH>3. Uso que no aceptamos</LegalH>
      <LegalP>
        No usen chatzen para estafa, phishing, cobro falso u oferta engañosa; apuesta ilegal; disparo
        en frío a quien no escribió ni tiene turno; ni contenido ilícito. Confirmación, recordatorio
        y follow-up de quien ya habló o agendó son parte del servicio. También valen las reglas de
        Meta en canales oficiales.
      </LegalP>
      <LegalH>4. Planes, pago y garantía</LegalH>
      <LegalP>
        Precios y recursos son los de la contratación. La suscripción es recurrente, cobrada por
        Stripe. Cancelen en la cuenta. El primer mes puede devolverse si piden en hasta 7 días — no
        si la cuenta se cierra por uso prohibido. Las tarifas de Meta en el número no las reembolsa
        chatzen.
      </LegalP>
      <LegalH>5–9. Canales, disponibilidad, PI, límite, foro</LegalH>
      <LegalP>
        La conexión oficial usa la API de Meta a través de un socio. El QR usa infraestructura
        propia y tiene riesgo de restricción de Meta. Buscamos operar de forma continua, sin
        garantizar fallas de internet, Meta o IA. El software y la marca son nuestros; el contenido
        de las conversaciones sigue de ustedes. En la medida de la ley brasileña, no respondemos por
        lucro cesante, no-show ni bloqueo del número por Meta. Aplica la legislación brasileña.
        Dudas: {e.email}.
      </LegalP>
    </>
  );
}

export function PrivacidadeEn() {
  return (
    <>
      <LegalP>
        <em>{LEGAL_REVIEW_BANNER.en}</em>
      </LegalP>
      <LegalP>
        This policy describes how {e.operator} (tax id {e.taxId}) handles personal data in {e.product},
        in line with Brazil's LGPD. Contact: {e.email}. Site: {e.site}.
      </LegalP>
      <LegalH>1. Two roles</LegalH>
      <LegalP>
        For account data (login, team, billing, support), chatzen is controller. For people who talk
        to your company on WhatsApp, Instagram or Facebook — name, phone, messages, bookings — your
        company is controller and chatzen processes as operator, only to provide the service.
      </LegalP>
      <LegalH>2. Data we process</LegalH>
      <LegalP>
        Account, workspace, contact cards you fill, inbox messages and media, calendar, billing via
        Stripe, and in-app support tickets. We do not sell personal data.
      </LegalP>
      <LegalH>3. Rights and contact</LegalH>
      <LegalP>
        People who chatted with your company ask that company for access, correction or deletion.
        chatzen account holders write to {e.email}.
      </LegalP>
    </>
  );
}

export function PrivacidadeEs() {
  return (
    <>
      <LegalP>
        <em>{LEGAL_REVIEW_BANNER.es}</em>
      </LegalP>
      <LegalP>
        Esta política describe cómo {e.operator} (CNPJ {e.taxId}) trata datos personales en{" "}
        {e.product}, conforme a la LGPD de Brasil. Contacto: {e.email}. Sitio: {e.site}.
      </LegalP>
      <LegalH>1. Dos papeles</LegalH>
      <LegalP>
        De los datos de la cuenta (login, equipo, cobro, soporte), chatzen es responsable. De las
        personas que hablan con su empresa en WhatsApp, Instagram o Facebook, su empresa es
        responsable y chatzen trata como encargada, solo para prestar el servicio.
      </LegalP>
      <LegalH>2. Datos que tratamos</LegalH>
      <LegalP>
        Cuenta, workspace, fichas que ustedes cargan, mensajes y medias del inbox, agenda, cobro vía
        Stripe y tickets de soporte. No vendemos datos personales.
      </LegalP>
      <LegalH>3. Derechos y contacto</LegalH>
      <LegalP>
        Quien conversó con su empresa pide acceso, corrección o exclusión a ella. Quien tiene cuenta
        en chatzen escribe a {e.email}.
      </LegalP>
    </>
  );
}
