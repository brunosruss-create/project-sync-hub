import * as React from "react";
import { Link } from "@tanstack/react-router";
import { ChevronDown, Menu, X } from "lucide-react";
import { BrandLockup } from "@/components/brand-mark";
import type { PlatformBrand } from "@/lib/platform-brand.functions";
import { formatPlanPrice, type BillingCurrency } from "@/lib/billing-pricing";
import { marketingPlanToProductId } from "@/lib/meta-ads";
import { landingBenefits, landingFaq, landingPlans } from "@/features/marketing/landing-i18n";
import { useLocale } from "@/i18n/locale-provider";
import {
  persistPublicLocale,
  publicAuthPath,
  publicHomePath,
  publicLocaleHref,
} from "@/i18n/public-locale";
import { UI_LOCALES, type UiLocale } from "@/i18n";
import { useNavigate } from "@tanstack/react-router";

type NavItem = { href: string; label: string; hint?: string };

type NavGroup = {
  id: string;
  label: string;
  href: string;
  items: NavItem[];
};

const SECTION_IDS = ["produto", "como-funciona", "planos", "faq"];

function useNavGroups(currency: BillingCurrency): NavGroup[] {
  const { t, locale } = useLocale();
  const benefits = landingBenefits(locale);
  const plans = landingPlans(locale);
  const faq = landingFaq(locale);
  return [
    {
      id: "produto",
      label: t("marketing.navProduct"),
      href: "#produto",
      items: [
        { href: "#produto", label: t("marketing.demoLive"), hint: t("marketing.demoLiveHint") },
        { href: "#como-funciona", label: t("marketing.journey"), hint: t("marketing.journeyHint") },
        {
          href: "#planos",
          label: t("marketing.plansGuarantee"),
          hint: t("marketing.plansGuaranteeHint"),
        },
      ],
    },
    {
      id: "como-funciona",
      label: t("marketing.navHow"),
      href: "#como-funciona",
      items: benefits.map((benefit) => ({
        href: `#beneficio-${benefit.scene}`,
        label: benefit.eyebrow,
        hint: benefit.title,
      })),
    },
    {
      id: "planos",
      label: t("marketing.navPlans"),
      href: "#planos",
      items: plans.map((plan) => ({
        href: `#plano-${plan.id}`,
        label: plan.name,
        hint: `${formatPlanPrice(marketingPlanToProductId(plan.id), currency, locale)}${plan.period} · ${plan.audience}`,
      })),
    },
    {
      id: "faq",
      label: t("marketing.navFaq"),
      href: "#faq",
      items: [
        ...faq.slice(0, 5).map((item) => ({
          href: `#faq-${item.id}`,
          label: item.q,
        })),
        { href: "#faq", label: t("marketing.seeAllFaq") },
      ],
    },
  ];
}

function hashFromHref(href: string): string | null {
  const index = href.indexOf("#");
  if (index === -1) return null;
  return href.slice(index + 1) || null;
}

/** Âncoras da LP na home do idioma atual (`/`, `/en`, `/es`). */
function marketingHashHref(locale: UiLocale, hash: string): string {
  const id = hash.replace(/^#/, "");
  return `${publicHomePath(locale)}#${id}`;
}

export function scrollMarketingTo(id: string, instant = false) {
  const page = document.querySelector<HTMLElement>(".mkt-page");
  const target = document.getElementById(id);
  if (!target || !page) return;

  const details = target.closest("details");
  if (details) details.open = true;

  const header = document.querySelector<HTMLElement>(".mkt-header");
  const offset = (header?.offsetHeight ?? 68) + 12;
  const top =
    target.getBoundingClientRect().top - page.getBoundingClientRect().top + page.scrollTop - offset;
  page.scrollTo({ top: Math.max(0, top), behavior: instant ? "auto" : "smooth" });
  history.replaceState(null, "", `#${id}`);
  (document.activeElement as HTMLElement | null)?.blur();
}

export function bindMarketingAnchors() {
  const onClick = (event: MouseEvent) => {
    if (
      event.defaultPrevented ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    const link = (event.target as HTMLElement | null)?.closest<HTMLAnchorElement>("a[href]");
    if (!link?.closest(".mkt-page")) return;
    const href = link.getAttribute("href") ?? "";
    const hash = hashFromHref(href);
    if (!hash) return;
    const onHome =
      window.location.pathname === "/" ||
      window.location.pathname === "/en" ||
      window.location.pathname === "/es";
    if (href.startsWith("/#") && !onHome) return;
    if (!href.startsWith("#") && !href.startsWith("/#")) return;
    event.preventDefault();
    scrollMarketingTo(hash);
  };

  document.addEventListener("click", onClick);
  const initial = window.location.hash.replace(/^#/, "");
  if (initial) {
    requestAnimationFrame(() => scrollMarketingTo(initial, true));
  }
  return () => document.removeEventListener("click", onClick);
}

function useActiveSection() {
  const [active, setActive] = React.useState("");

  React.useEffect(() => {
    const root = document.querySelector(".mkt-page");
    const nodes = SECTION_IDS.map((id) => document.getElementById(id)).filter(
      (node): node is HTMLElement => node != null,
    );
    if (!root || nodes.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible?.target.id) setActive(visible.target.id);
      },
      { root, rootMargin: "-18% 0px -62% 0px", threshold: [0.15, 0.35, 0.6] },
    );
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, []);

  return active;
}

function LanguageSwitcher() {
  const { t, locale } = useLocale();
  const navigate = useNavigate();
  return (
    <label
      className="mkt-lang"
      style={{
        fontSize: 12,
        color: "var(--mkt-muted)",
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
      }}
    >
      <span className="sr-only">{t("marketing.langLabel")}</span>
      <select
        value={locale}
        aria-label={t("marketing.langLabel")}
        onChange={(e) => {
          const next = e.target.value as UiLocale;
          persistPublicLocale(next);
          const href = publicLocaleHref(next, window.location.search);
          void navigate({ href, replace: true });
        }}
        style={{
          background: "transparent",
          border: "1px solid color-mix(in oklab, var(--mkt-muted) 35%, transparent)",
          color: "inherit",
          borderRadius: 999,
          padding: "4px 8px",
          fontSize: 12,
        }}
      >
        {UI_LOCALES.map((loc) => (
          <option key={loc} value={loc}>
            {loc === "pt" ? "PT" : loc === "en" ? "EN" : "ES"}
          </option>
        ))}
      </select>
    </label>
  );
}

export function MarketingHeader({
  brand,
  showNav = true,
  currency = "brl",
}: {
  brand?: PlatformBrand;
  showNav?: boolean;
  currency?: BillingCurrency;
}) {
  const { t, locale } = useLocale();
  const homePath = publicHomePath(locale);
  const navGroups = useNavGroups(currency);
  const active = useActiveSection();
  const [mobileOpen, setMobileOpen] = React.useState(false);

  React.useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  const closeAll = () => {
    setMobileOpen(false);
  };

  return (
    <header className={`mkt-header ${mobileOpen ? "is-menu-open" : ""}`}>
      <div className="mkt-container mkt-header-inner">
        <Link to={homePath} className="mkt-logo" aria-label={t("marketing.homeAria")} onClick={closeAll}>
          <BrandLockup markSize={25} wordHeight={16} brand={brand} forceTheme="dark" />
        </Link>
        {showNav && (
          <nav className="mkt-nav" aria-label={t("marketing.navAria")}>
            {navGroups.map((group) => (
              <div
                className={`mkt-nav-item ${active === group.id ? "is-active" : ""}`}
                key={group.id}
              >
                <a className="mkt-nav-trigger" href={group.href} aria-haspopup="true">
                  {group.label}
                  <ChevronDown size={14} />
                </a>
                <div className="mkt-dropdown" role="menu">
                  {group.items.map((item) => (
                    <a
                      href={item.href}
                      key={item.href + item.label}
                      role="menuitem"
                      onClick={closeAll}
                    >
                      <strong>{item.label}</strong>
                      {item.hint && <span>{item.hint}</span>}
                    </a>
                  ))}
                </div>
              </div>
            ))}
          </nav>
        )}
        <div className="mkt-header-actions">
          <LanguageSwitcher />
          <a href={publicAuthPath("/login", locale)} className="mkt-login">
            {t("marketing.login")}
          </a>
          {showNav && (
            <button
              type="button"
              className="mkt-menu-btn"
              aria-expanded={mobileOpen}
              aria-controls="mkt-mobile-nav"
              aria-label={mobileOpen ? t("marketing.closeMenu") : t("marketing.openMenu")}
              onClick={() => setMobileOpen((open) => !open)}
            >
              {mobileOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          )}
        </div>
      </div>
      {showNav && mobileOpen && (
        <div className="mkt-mobile-nav" id="mkt-mobile-nav">
          <div className="mkt-container">
            {navGroups.map((group) => (
              <div className="mkt-mobile-group" key={group.id}>
                <a className="mkt-mobile-title" href={group.href} onClick={closeAll}>
                  {group.label}
                </a>
                {group.items.map((item) => (
                  <a href={item.href} key={item.href + item.label} onClick={closeAll}>
                    {item.label}
                  </a>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </header>
  );
}

export function MarketingFooter({ brand }: { brand?: PlatformBrand }) {
  const { t, locale } = useLocale();
  const homePath = publicHomePath(locale);
  return (
    <footer className="mkt-footer">
      <div className="mkt-container">
        <div className="mkt-footer-top">
          <Link to={homePath} className="mkt-logo" aria-label={t("marketing.homeAria")}>
            <BrandLockup markSize={23} wordHeight={15} brand={brand} forceTheme="dark" />
          </Link>
          <div className="mkt-footer-links">
            <a href={marketingHashHref(locale, "produto")}>{t("marketing.navProduct")}</a>
            <a href={marketingHashHref(locale, "planos")}>{t("marketing.navPlans")}</a>
            <Link to="/termos">{t("marketing.terms")}</Link>
            <Link to="/privacidade">{t("marketing.privacy")}</Link>
            <a href={publicAuthPath("/login", locale)}>{t("marketing.login")}</a>
          </div>
        </div>
        <div className="mkt-footer-bottom">
          © {new Date().getFullYear()} chatzen. {t("marketing.footerTag")}
        </div>
      </div>
    </footer>
  );
}
