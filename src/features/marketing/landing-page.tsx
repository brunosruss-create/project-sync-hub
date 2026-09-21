import * as React from "react";
import { ArrowDown, Check, Minus, ShieldCheck } from "lucide-react";
import type { PlatformBrand } from "@/lib/platform-brand.functions";
import { ConversationHint } from "@/features/marketing/conversation-hint";
import {
  landingAssurances,
  landingBenefits,
  landingFaq,
  landingMetaNote,
  landingPlans,
  landingQuotaNote,
  landingResults,
  landingSeal,
} from "@/features/marketing/landing-i18n";
import { BenefitScene, LiveProductDemo } from "@/features/marketing/live-product-demo";
import {
  LandingVslVideo,
  landingSelfHostedVslSrc,
} from "@/features/marketing/landing-vsl-video";
import {
  LandingYoutubeShort,
  landingYoutubeShortId,
} from "@/features/marketing/landing-youtube-short";
import {
  bindMarketingAnchors,
  MarketingFooter,
  MarketingHeader,
} from "@/features/marketing/marketing-chrome";
import {
  landingCheckoutHref,
  onLandingCheckoutClick,
  useLandingMeta,
} from "@/features/marketing/landing-meta";
import { formatPlanPrice, type BillingCurrency } from "@/lib/billing-pricing";
import { marketingPlanToProductId } from "@/lib/meta-ads";
import "@/features/marketing/marketing.css";
import { useLocale } from "@/i18n/locale-provider";
import { persistGeoCountryHint } from "@/i18n/public-locale";
import { WhatsAppTextLink } from "@/features/marketing/whatsapp-float-button";

export function LandingPage({
  brand,
  pixelId,
  suggestedCurrency = "brl",
  detectedCountry = null,
  salesWhatsAppE164 = null,
}: {
  brand?: PlatformBrand;
  pixelId?: string | null;
  suggestedCurrency?: BillingCurrency;
  detectedCountry?: string | null;
  salesWhatsAppE164?: string | null;
}) {
  const { t, locale } = useLocale();
  React.useEffect(() => {
    persistGeoCountryHint(detectedCountry);
  }, [detectedCountry]);
  const currency = suggestedCurrency;
  const benefits = landingBenefits(locale);
  const results = landingResults(locale);
  const assurances = landingAssurances(locale);
  const plans = landingPlans(locale);
  const faq = landingFaq(locale);
  const seal = landingSeal(locale);
  const quotaNote = landingQuotaNote(locale);
  const metaNote = landingMetaNote(locale);
  const vslSrc = landingSelfHostedVslSrc(locale);
  const youtubeShortId = landingYoutubeShortId(locale);
  const heroVideo = Boolean(vslSrc || youtubeShortId);
  /** LP PT/ES: vídeo no hero → inbox completo na seção Atendimento (como antes no ES). */
  const atencionLiveDemoInStory = heroVideo;
  React.useEffect(() => bindMarketingAnchors(), []);
  useLandingMeta(pixelId, currency);

  return (
    <div className="mkt-page">
      <MarketingHeader brand={brand} currency={currency} />

      <main>
        <section className="mkt-hero mkt-container">
          <span className="mkt-kicker">{t("marketing.kicker")}</span>
          <h1 className="mkt-display">{t("marketing.heroTitle")}</h1>
          <p className="mkt-lead">{t("marketing.heroLead")}</p>
          <div className="mkt-hero-actions">
            <a className="mkt-primary" href="#planos">
              {t("marketing.choosePlan")}
            </a>
            <a className="mkt-secondary" href="#produto">
              {t("marketing.seeWorking")} <ArrowDown size={15} />
            </a>
            <WhatsAppTextLink e164={salesWhatsAppE164} className="mkt-whatsapp-text">
              {t("marketing.talkWhatsApp")}
            </WhatsAppTextLink>
          </div>
          <p className="mkt-hero-guarantee">{t("marketing.heroGuarantee")}</p>
          <p className="mkt-hero-speed">{t("marketing.heroSpeed")}</p>
          <div className="mkt-niche-chips" aria-label={t("marketing.nicheAria")}>
            <span>{t("marketing.niche1")}</span>
            <span>{t("marketing.niche2")}</span>
            <span>{t("marketing.niche3")}</span>
            <span>{t("marketing.niche4")}</span>
          </div>
          <p className="mkt-hero-note">{t("marketing.heroNote")}</p>
          <div className="mkt-proofline" aria-label={t("marketing.proofAria")}>
            <span>
              <i /> {t("marketing.proof1")}
            </span>
            <span>
              <i /> {t("marketing.proof2")}
            </span>
            <span>
              <i /> {t("marketing.proof3")}
            </span>
            <span>
              <i /> {t("marketing.proof4")}
            </span>
          </div>
        </section>

        <section
          id="produto"
          className={
            heroVideo ? "mkt-product-wrap is-youtube-hero" : "mkt-product-wrap is-live-demo"
          }
        >
          {vslSrc ? (
            <>
              <LandingVslVideo src={vslSrc} />
              <div className="mkt-youtube-plans-cta-wrap">
                <a className="mkt-primary mkt-youtube-plans-cta" href="#planos">
                  {t("marketing.choosePlan")}
                </a>
                <WhatsAppTextLink e164={salesWhatsAppE164} className="mkt-secondary mkt-youtube-plans-cta">
                  {t("marketing.talkWhatsApp")}
                </WhatsAppTextLink>
              </div>
              <p className="mkt-demo-caption">{t("marketing.landingVideoCaption")}</p>
            </>
          ) : youtubeShortId ? (
            <>
              <LandingYoutubeShort videoId={youtubeShortId} />
              <div className="mkt-youtube-plans-cta-wrap">
                <a className="mkt-primary mkt-youtube-plans-cta" href="#planos">
                  {t("marketing.choosePlan")}
                </a>
                <WhatsAppTextLink e164={salesWhatsAppE164} className="mkt-secondary mkt-youtube-plans-cta">
                  {t("marketing.talkWhatsApp")}
                </WhatsAppTextLink>
              </div>
              <p className="mkt-demo-caption">{t("marketing.landingVideoCaption")}</p>
            </>
          ) : (
            <>
              <LiveProductDemo brand={brand} />
              <div className="mkt-youtube-plans-cta-wrap">
                <a className="mkt-primary mkt-youtube-plans-cta" href="#planos">
                  {t("marketing.choosePlan")}
                </a>
                <WhatsAppTextLink e164={salesWhatsAppE164} className="mkt-secondary mkt-youtube-plans-cta">
                  {t("marketing.talkWhatsApp")}
                </WhatsAppTextLink>
              </div>
              <p className="mkt-demo-caption">{t("marketing.demoCaption")}</p>
            </>
          )}
        </section>

        <section className="mkt-section mkt-social-band" aria-label={t("marketing.socialProofAria")}>
          <div className="mkt-container">
            <span className="mkt-kicker">{t("marketing.socialProofKicker")}</span>
            <div className="mkt-stats">
              <div>
                <strong>{t("marketing.statBusinessesValue")}</strong>
                <span>{t("marketing.statBusinessesLabel")}</span>
              </div>
              <div>
                <strong>{t("marketing.statBookingsValue")}</strong>
                <span>{t("marketing.statBookingsLabel")}</span>
              </div>
            </div>
            <div className="mkt-quotes-block">
              <h2 className="mkt-quotes-title">{t("marketing.quotesTitle")}</h2>
              <div className="mkt-quotes" aria-label={t("marketing.quotesAria")}>
                <blockquote>
                  <p>{t("marketing.quote1Text")}</p>
                  <cite>{t("marketing.quote1Who")}</cite>
                </blockquote>
                <blockquote>
                  <p>{t("marketing.quote2Text")}</p>
                  <cite>{t("marketing.quote2Who")}</cite>
                </blockquote>
                <blockquote>
                  <p>{t("marketing.quote3Text")}</p>
                  <cite>{t("marketing.quote3Who")}</cite>
                </blockquote>
              </div>
            </div>
          </div>
        </section>

        <section className="mkt-section mkt-start-steps" aria-labelledby="mkt-start-title">
          <div className="mkt-container">
            <span className="mkt-kicker">{t("marketing.startKicker")}</span>
            <h2 id="mkt-start-title" className="mkt-section-title">
              {t("marketing.startTitle")}
            </h2>
            <p className="mkt-lead">{t("marketing.startLead")}</p>
            <ol className="mkt-steps">
              <li>
                <strong>{t("marketing.startStep1Title")}</strong>
                <span>{t("marketing.startStep1Text")}</span>
              </li>
              <li>
                <strong>{t("marketing.startStep2Title")}</strong>
                <span>{t("marketing.startStep2Text")}</span>
              </li>
              <li>
                <strong>{t("marketing.startStep3Title")}</strong>
                <span>{t("marketing.startStep3Text")}</span>
              </li>
            </ol>
            <p className="mkt-start-note">{t("marketing.startNote")}</p>
          </div>
        </section>

        <section id="como-funciona" className="mkt-section">
          <div className="mkt-container">
            <div className="mkt-story-intro">
              <span className="mkt-kicker">{t("marketing.storyKicker")}</span>
              <h2 className="mkt-section-title">{t("marketing.storyTitle")}</h2>
              <p className="mkt-lead">{t("marketing.storyLead")}</p>
            </div>

            <div className="mkt-story">
              {benefits.map((benefit) => (
                <article
                  className={
                    atencionLiveDemoInStory && benefit.scene === "conversation"
                      ? "mkt-story-row is-es-atencion-demo"
                      : "mkt-story-row"
                  }
                  id={`beneficio-${benefit.scene}`}
                  key={benefit.title}
                >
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
                    {atencionLiveDemoInStory && benefit.scene === "conversation" ? (
                      <div className="mkt-story-product-embed">
                        <LiveProductDemo brand={brand} />
                      </div>
                    ) : (
                      <BenefitScene scene={benefit.scene} />
                    )}
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="mkt-result-band" aria-label={t("marketing.resultsAria")}>
          <div className="mkt-container mkt-results">
            {results.map((result) => (
              <div key={result}>{result}</div>
            ))}
          </div>
        </section>

        <section id="planos" className="mkt-section">
          <div className="mkt-container">
            <div className="mkt-plans-head">
              <div>
                <span className="mkt-kicker">{t("marketing.plansKicker")}</span>
                <h2 className="mkt-section-title">{t("marketing.plansTitle")}</h2>
                <p className="mkt-plan-quota-lead">{t("marketing.plansLead")}</p>
              </div>
            </div>

            <div className="mkt-plan-grid">
              {plans.map((plan) => (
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
                    <strong>
                      {formatPlanPrice(marketingPlanToProductId(plan.id), currency, locale)}
                    </strong>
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
                                {item.included === false ? t("marketing.notIncluded") : ""}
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
                      <strong>{seal.title}</strong>
                      <span>{seal.text}</span>
                    </div>
                  </div>
                  <a
                    className="mkt-plan-cta"
                    href={landingCheckoutHref(plan.id, locale)}
                    onClick={(event) =>
                      onLandingCheckoutClick(event, plan.id, pixelId, currency, locale)
                    }
                  >
                    {plan.cta}
                  </a>
                </article>
              ))}
            </div>

            <div className="mkt-offer">
              {assurances.map((assurance) => (
                <div className="mkt-offer-item" key={assurance.title}>
                  <ShieldCheck size={16} />
                  <div>
                    <strong>{assurance.title}</strong>
                    <span>{assurance.text}</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="mkt-plan-notes">
              <p className="mkt-conversation-note">{quotaNote}</p>
              <p className="mkt-meta-note">{metaNote}</p>
            </div>
          </div>
        </section>

        <section id="faq" className="mkt-section">
          <div className="mkt-container mkt-faq-layout">
            <div>
              <span className="mkt-kicker">{t("marketing.faqKicker")}</span>
              <h2 className="mkt-section-title">{t("marketing.faqTitle")}</h2>
            </div>
            <div className="mkt-faq-list">
              {faq.map((item) => (
                <details className="mkt-faq-item" id={`faq-${item.id}`} key={item.id}>
                  <summary>{item.q}</summary>
                  <p>{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="mkt-final-cta">
          <h2>{t("marketing.finalTitle")}</h2>
          <p>{t("marketing.finalLead")}</p>
          <div className="mkt-final-actions">
            <a className="mkt-primary" href="#planos">
              {t("marketing.choosePlan")}
            </a>
            <WhatsAppTextLink e164={salesWhatsAppE164} className="mkt-secondary">
              {t("marketing.talkWhatsApp")}
            </WhatsAppTextLink>
          </div>
        </section>
      </main>

      <MarketingFooter brand={brand} />
    </div>
  );
}
