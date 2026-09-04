import * as React from "react";
import { Link } from "@tanstack/react-router";
import { ChevronDown, Menu, X } from "lucide-react";
import { BrandLockup } from "@/components/brand-mark";
import type { PlatformBrand } from "@/lib/platform-brand.functions";
import { MARKETING_BENEFITS } from "@/features/marketing/benefits";
import { MARKETING_FAQ } from "@/features/marketing/faq";
import { formatBrl, MARKETING_PLANS } from "@/features/marketing/plans";

type NavItem = { href: string; label: string; hint?: string };

type NavGroup = {
  id: string;
  label: string;
  href: string;
  items: NavItem[];
};

const NAV_GROUPS: NavGroup[] = [
  {
    id: "produto",
    label: "Produto",
    href: "#produto",
    items: [
      { href: "#produto", label: "Demonstração ao vivo", hint: "A secretária atendendo e marcando horário" },
      { href: "#como-funciona", label: "Jornada completa", hint: "Do primeiro \"oi\" ao lembrete" },
      { href: "#planos", label: "Planos e garantia", hint: "Começar, Recepção e Operação" },
    ],
  },
  {
    id: "como-funciona",
    label: "Como funciona",
    href: "#como-funciona",
    items: MARKETING_BENEFITS.map((benefit) => ({
      href: `#beneficio-${benefit.scene}`,
      label: benefit.eyebrow,
      hint: benefit.title,
    })),
  },
  {
    id: "planos",
    label: "Planos",
    href: "#planos",
    items: MARKETING_PLANS.map((plan) => ({
      href: `#plano-${plan.id}`,
      label: plan.name,
      hint: `${formatBrl(plan.price)}${plan.period} · ${plan.audience}`,
    })),
  },
  {
    id: "faq",
    label: "Dúvidas",
    href: "#faq",
    items: [
      ...MARKETING_FAQ.slice(0, 5).map((item) => ({
        href: `#faq-${item.id}`,
        label: item.q,
      })),
      { href: "#faq", label: "Ver todas as dúvidas" },
    ],
  },
];

const SECTION_IDS = NAV_GROUPS.map((group) => group.id);

function hashFromHref(href: string): string | null {
  const index = href.indexOf("#");
  if (index === -1) return null;
  return href.slice(index + 1) || null;
}

export function scrollMarketingTo(id: string, instant = false) {
  const page = document.querySelector<HTMLElement>(".mkt-page");
  const target = document.getElementById(id);
  if (!target || !page) return;

  const details = target.closest("details");
  if (details) details.open = true;

  const header = document.querySelector<HTMLElement>(".mkt-header");
  const offset = (header?.offsetHeight ?? 68) + 12;
  const top = target.getBoundingClientRect().top - page.getBoundingClientRect().top + page.scrollTop - offset;
  page.scrollTo({ top: Math.max(0, top), behavior: instant ? "auto" : "smooth" });
  history.replaceState(null, "", `#${id}`);
  (document.activeElement as HTMLElement | null)?.blur();
}

export function bindMarketingAnchors() {
  const onClick = (event: MouseEvent) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    const link = (event.target as HTMLElement | null)?.closest<HTMLAnchorElement>("a[href]");
    if (!link?.closest(".mkt-page")) return;
    const href = link.getAttribute("href") ?? "";
    const hash = hashFromHref(href);
    if (!hash) return;
    const onHome = window.location.pathname === "/";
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

export function MarketingHeader({
  brand,
  showNav = true,
}: {
  brand?: PlatformBrand;
  showNav?: boolean;
}) {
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
        <Link to="/" className="mkt-logo" aria-label="chatzen — início" onClick={closeAll}>
          <BrandLockup markSize={25} wordHeight={16} brand={brand} forceTheme="dark" />
        </Link>
        {showNav && (
          <nav className="mkt-nav" aria-label="Navegação da página">
            {NAV_GROUPS.map((group) => (
              <div className={`mkt-nav-item ${active === group.id ? "is-active" : ""}`} key={group.id}>
                <a className="mkt-nav-trigger" href={group.href} aria-haspopup="true">
                  {group.label}
                  <ChevronDown size={14} />
                </a>
                <div className="mkt-dropdown" role="menu">
                  {group.items.map((item) => (
                    <a href={item.href} key={item.href + item.label} role="menuitem" onClick={closeAll}>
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
          <Link to="/login" className="mkt-login">
            Entrar
          </Link>
          {showNav && (
            <button
              type="button"
              className="mkt-menu-btn"
              aria-expanded={mobileOpen}
              aria-controls="mkt-mobile-nav"
              aria-label={mobileOpen ? "Fechar menu" : "Abrir menu"}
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
            {NAV_GROUPS.map((group) => (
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
  return (
    <footer className="mkt-footer">
      <div className="mkt-container">
        <div className="mkt-footer-top">
          <Link to="/" className="mkt-logo" aria-label="chatzen — início">
            <BrandLockup markSize={23} wordHeight={15} brand={brand} forceTheme="dark" />
          </Link>
          <div className="mkt-footer-links">
            <a href="/#produto">Produto</a>
            <a href="/#planos">Planos</a>
            <Link to="/termos">Termos de uso</Link>
            <Link to="/privacidade">Privacidade</Link>
            <Link to="/login">Entrar</Link>
          </div>
        </div>
        <div className="mkt-footer-bottom">
          © {new Date().getFullYear()} chatzen. Atendimento, agenda e equipe no mesmo fluxo.
        </div>
      </div>
    </footer>
  );
}
