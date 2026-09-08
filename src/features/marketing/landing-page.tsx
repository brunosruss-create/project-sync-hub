import * as React from "react";
import { ArrowDown, Check, Minus, ShieldCheck } from "lucide-react";
import type { PlatformBrand } from "@/lib/platform-brand.functions";
import { MARKETING_BENEFITS, RESULT_STRIP } from "@/features/marketing/benefits";
import { ConversationHint } from "@/features/marketing/conversation-hint";
import { MARKETING_FAQ } from "@/features/marketing/faq";
import { BenefitScene, LiveProductDemo } from "@/features/marketing/live-product-demo";
import {
  bindMarketingAnchors,
  MarketingFooter,
  MarketingHeader,
} from "@/features/marketing/marketing-chrome";
import {
  formatBrl,
  MARKETING_PLANS,
  CONVERSATION_QUOTA_NOTE,
  META_FEE_NOTE,
  PLAN_ASSURANCES,
  PLAN_GUARANTEE_SEAL,
} from "@/features/marketing/plans";
import {
  landingCheckoutHref,
  onLandingCheckoutClick,
  useLandingMeta,
} from "@/features/marketing/landing-meta";
import "@/features/marketing/marketing.css";

export function LandingPage({
  brand,
  pixelId,
}: {
  brand?: PlatformBrand;
  pixelId?: string | null;
}) {
  React.useEffect(() => bindMarketingAnchors(), []);
  useLandingMeta(pixelId);

  return (
    <div className="mkt-page">
      <MarketingHeader brand={brand} />

      <main>
        <section className="mkt-hero mkt-container">
          <span className="mkt-kicker">Secretária de IA para WhatsApp</span>
          <h1 className="mkt-display">
            Sua secretária atende no WhatsApp e marca o horário sozinha.
          </h1>
          <p className="mkt-lead">
            Ela entende o pedido, consulta seus serviços, seus profissionais e os horários livres,
            marca na agenda e confirma com o cliente. Sua equipe entra só quando precisa de gente.
          </p>
          <div className="mkt-hero-actions">
            <a className="mkt-primary" href="#produto">
              Ver a secretária trabalhando <ArrowDown size={15} />
            </a>
            <a className="mkt-secondary" href="#planos">
              Ver planos
            </a>
          </div>
          <p className="mkt-hero-note">
            Instagram e Facebook no inbox: a partir do Recepção. Publicação nas redes: Operação.
          </p>
          <div className="mkt-proofline" aria-label="O que a secretária faz">
            <span>
              <i /> Responde em segundos
            </span>
            <span>
              <i /> Marca na agenda
            </span>
            <span>
              <i /> Confirma e lembra
            </span>
            <span>
              <i /> Transfere para a equipe
            </span>
          </div>
        </section>

        <section id="produto" className="mkt-product-wrap">
          <LiveProductDemo brand={brand} />
          <p className="mkt-demo-caption">
            Inbox de WhatsApp, Instagram e Facebook — incluído a partir do plano Recepção.
          </p>
        </section>

        <section id="como-funciona" className="mkt-section">
          <div className="mkt-container">
            <div className="mkt-story-intro">
              <span className="mkt-kicker">Da mensagem ao horário confirmado</span>
              <h2 className="mkt-section-title">
                O que a secretária faz sozinha, do "oi" até o lembrete.
              </h2>
              <p className="mkt-lead">
                Ela não só sugere horário: marca na agenda, confirma com o cliente e chama sua
                equipe quando a conversa precisa de gente.
              </p>
            </div>

            <div className="mkt-story">
              {MARKETING_BENEFITS.map((benefit) => (
                <article className="mkt-story-row" id={`beneficio-${benefit.scene}`} key={benefit.title}>
                  <div className="mkt-story-copy">
                    <span className="mkt-kicker">{benefit.eyebrow}</span>
                    <h3>{benefit.title}</h3>
                    <p>{benefit.text}</p>
                    <div className="mkt-story-result">
                      <Check size={15} />
                      <span>{benefit.result}</span>
                    </div>
                  </div>
                  <div className="mkt-story-visual">
                    <BenefitScene scene={benefit.scene} />
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="mkt-result-band" aria-label="Resultados operacionais">
          <div className="mkt-container mkt-results">
            {RESULT_STRIP.map((result) => (
              <div key={result}>{result}</div>
            ))}
          </div>
        </section>

        <section id="planos" className="mkt-section">
          <div className="mkt-container">
            <div className="mkt-offer">
              {PLAN_ASSURANCES.map((assurance) => (
                <div className="mkt-offer-item" key={assurance.title}>
                  <ShieldCheck size={16} />
                  <div>
                    <strong>{assurance.title}</strong>
                    <span>{assurance.text}</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="mkt-plans-head">
              <div>
                <span className="mkt-kicker">Escolha pelos canais que você atende</span>
                <h2 className="mkt-section-title">
                  Só WhatsApp, os três canais, ou os três canais com as redes.
                </h2>
                <p className="mkt-plan-quota-lead">
                  O plano limita pessoas que te escreveram no mês — não cada mensagem.
                </p>
              </div>
            </div>

            <div className="mkt-plan-grid">
              {MARKETING_PLANS.map((plan) => (
                <article
                  className={`mkt-plan ${plan.featured ? "is-featured" : ""}`}
                  id={`plano-${plan.id}`}
                  data-meta-plan={plan.id}
                  key={plan.id}
                >
                  {plan.badge && <span className="mkt-plan-badge">{plan.badge}</span>}
                  <span className="mkt-plan-audience">{plan.audience}</span>
                  <h3>{plan.name}</h3>
                  <p className="mkt-plan-blurb">{plan.blurb}</p>
                  <div className="mkt-plan-price">
                    <strong>{formatBrl(plan.price)}</strong>
                    <span>{plan.period}</span>
                  </div>
                  <div className="mkt-plan-groups">
                    {plan.groups.map((group) => (
                      <div className="mkt-plan-group" key={group.label}>
                        <span className="mkt-plan-group-label">{group.label}</span>
                        <ul>
                          {group.items.map((item) => (
                            <li className={item.included === false ? "is-off" : ""} key={item.text}>
                              {item.included === false ? <Minus size={14} /> : <Check size={14} />}
                              <span>
                                {item.text}
                                {item.hint ? <ConversationHint text={item.hint} /> : null}
                                {item.included === false ? " — não incluído" : ""}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                  <div className="mkt-plan-seal">
                    <ShieldCheck size={16} aria-hidden />
                    <div>
                      <strong>{PLAN_GUARANTEE_SEAL.title}</strong>
                      <span>{PLAN_GUARANTEE_SEAL.text}</span>
                    </div>
                  </div>
                  <a
                    className="mkt-plan-cta"
                    href={landingCheckoutHref(plan.id)}
                    onClick={(event) => onLandingCheckoutClick(event, plan.id, pixelId)}
                  >
                    {plan.cta}
                  </a>
                </article>
              ))}
            </div>
            <div className="mkt-plan-notes">
              <p className="mkt-conversation-note">{CONVERSATION_QUOTA_NOTE}</p>
              <p className="mkt-meta-note">{META_FEE_NOTE}</p>
            </div>
          </div>
        </section>

        <section id="faq" className="mkt-section">
          <div className="mkt-container mkt-faq-layout">
            <div>
              <span className="mkt-kicker">Dúvidas frequentes</span>
              <h2 className="mkt-section-title">Tudo o que você precisa saber para começar.</h2>
            </div>
            <div className="mkt-faq-list">
              {MARKETING_FAQ.map((item) => (
                <details className="mkt-faq-item" id={`faq-${item.id}`} key={item.id}>
                  <summary>{item.q}</summary>
                  <p>{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="mkt-final-cta">
          <h2>Coloque a secretária para atender ainda hoje.</h2>
          <p>
            Conecte o WhatsApp, cadastre serviços e horários e deixe a agenda encher sozinha — com
            7 dias de garantia na primeira mensalidade.
          </p>
          <a className="mkt-primary" href="#planos">
            Conhecer os planos
          </a>
        </section>
      </main>

      <MarketingFooter brand={brand} />
    </div>
  );
}
