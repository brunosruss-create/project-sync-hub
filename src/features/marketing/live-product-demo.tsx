import * as React from "react";
import { StylizedZ } from "@/components/brand-mark";
import { useLocale } from "@/i18n/locale-provider";
import type { PlatformBrand } from "@/lib/platform-brand.functions";
import {
  BellRing,
  CalendarDays,
  Check,
  ChevronLeft,
  CircleUserRound,
  Clock,
  Clock3,
  LayoutDashboard,
  MessageCircle,
  MessageSquare,
  Mic,
  Paperclip,
  Plug,
  Send,
  Share2,
  Smile,
  Sparkles,
  Tag,
  UsersRound,
} from "lucide-react";

type Channel = "whatsapp" | "instagram" | "facebook";

const CHANNEL_MARK: Record<Channel, { label: string; color: string; path: string }> = {
  whatsapp: {
    label: "WhatsApp",
    color: "#25D366",
    path: "M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.435 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z",
  },
  instagram: {
    label: "Instagram",
    color: "#E4405F",
    path: "M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z",
  },
  facebook: {
    label: "Facebook",
    color: "#1877F2",
    path: "M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z",
  },
};

const FACES = {
  marina: "/marketing/faces/marina.jpg",
  camila: "/marketing/faces/camila.jpg",
  rafael: "/marketing/faces/rafael.jpg",
} as const;

function ChannelIcon({
  channel,
  size = 10,
  onColor,
}: {
  channel: Channel;
  size?: number;
  onColor?: boolean;
}) {
  const mark = CHANNEL_MARK[channel];
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <path fill={onColor ? "#fff" : mark.color} d={mark.path} />
    </svg>
  );
}

function DemoAvatar({
  initials,
  channel,
  photo,
  size = 42,
  online,
}: {
  initials: string;
  channel?: Channel;
  photo?: string;
  size?: number;
  online?: boolean;
}) {
  const [failed, setFailed] = React.useState(false);
  const wrap = size + 10;
  return (
    <span className="mkt-avatar-wrap" style={{ width: wrap, height: wrap }}>
      {photo && !failed ? (
        <img
          className="mkt-avatar-photo"
          src={photo}
          alt=""
          width={size}
          height={size}
          style={{ width: size, height: size }}
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="mkt-avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.32) }}>
          {initials}
        </span>
      )}
      {channel && (
        <span className="mkt-channel-badge" title={CHANNEL_MARK[channel].label}>
          <ChannelIcon channel={channel} size={15} />
        </span>
      )}
      {online && <i className="mkt-online-dot" />}
    </span>
  );
}

type Scene = "conversation" | "schedule" | "kanban" | "timeline" | "settings";

function useDemoStage(max: number, interval = 2300) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [visible, setVisible] = React.useState(false);
  const [stage, setStage] = React.useState(0);

  React.useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(entry?.isIntersecting === true),
      { threshold: 0.25 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  React.useEffect(() => {
    if (!visible || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setStage(max);
      return;
    }
    setStage(0);
    const timer = window.setInterval(
      () => setStage((current) => (current + 1) % (max + 1)),
      interval,
    );
    return () => window.clearInterval(timer);
  }, [interval, max, visible]);

  return { ref, stage };
}

function DemoAppMark({ brand }: { brand?: PlatformBrand }) {
  const src = brand?.markUrl || brand?.markDarkUrl;
  if (src) {
    return (
      <div className="mkt-sidebar-mark is-image" aria-hidden>
        <img src={src} alt="" width={30} height={30} />
      </div>
    );
  }
  return (
    <div className="mkt-sidebar-mark" aria-hidden>
      <StylizedZ size={17} />
    </div>
  );
}

export function LiveProductDemo({
  brand,
  layout = "hero",
}: {
  brand?: PlatformBrand;
  /** `story` — escala para a coluna de benefícios (LP ES). */
  layout?: "hero" | "story";
}) {
  const { t } = useLocale();
  const { ref, stage } = useDemoStage(4, 2100);

  return (
    <div
      ref={ref}
      className={`mkt-product-stage${layout === "story" ? " is-story-compact" : ""}`}
      aria-label={t("marketing.demo.aria")}
    >
      <div className="mkt-product-glow" aria-hidden />
      <div className="mkt-app-shell">
        <AppTop />
        <div className="mkt-app-body">
          <aside className="mkt-app-sidebar" aria-hidden>
            <DemoAppMark brand={brand} />
            <span>
              <LayoutDashboard />
            </span>
            <span className="is-active">
              <MessageSquare />
            </span>
            <span>
              <CalendarDays />
            </span>
            <span>
              <Tag />
            </span>
            <span>
              <UsersRound />
            </span>
            <span>
              <Plug />
            </span>
            <span>
              <Share2 />
            </span>
          </aside>
          <div className="mkt-conversation-list">
            <div className="mkt-list-title">
              <strong>{t("marketing.demo.conversations")}</strong>
            </div>
            <div className="mkt-list-search">{t("marketing.demo.search")}</div>
            <div className="mkt-channel-pills" aria-hidden>
              <span className="is-on">{t("marketing.demo.all")}</span>
              <span>WhatsApp</span>
              <span>Instagram</span>
              <span>Facebook</span>
            </div>
            <ContactRow
              active
              initials="MC"
              photo={FACES.marina}
              channel="whatsapp"
              name="Marina Costa"
              text={t("marketing.demo.previewMarina")}
            />
            <ContactRow
              initials="CL"
              photo={FACES.camila}
              channel="instagram"
              name="Camila Lima"
              text={t("marketing.demo.previewCamila")}
            />
            <ContactRow
              initials="RA"
              photo={FACES.rafael}
              channel="facebook"
              name="Rafael Alves"
              text={t("marketing.demo.previewRafael")}
            />
          </div>
          <section className="mkt-chat-panel">
            <div className="mkt-chat-head">
              <DemoAvatar initials="MC" photo={FACES.marina} channel="whatsapp" online />
              <div>
                <strong>Marina Costa</strong>
                <em className="mkt-chat-source">{t("marketing.demo.onlineNow")}</em>
              </div>
              <span className="mkt-demo-action">{t("marketing.demo.transfer")}</span>
              <span className="mkt-demo-action is-primary">{t("marketing.demo.book")}</span>
            </div>
            <div className="mkt-chat-flow">
              <Bubble visible={stage >= 0} side="client">
                {t("marketing.demo.bubble1")}
              </Bubble>
              <Bubble visible={stage >= 1} side="assistant">
                {t("marketing.demo.bubble2")}
              </Bubble>
              <Bubble visible={stage >= 2} side="client">
                {t("marketing.demo.bubble3")}
              </Bubble>
              <Bubble visible={stage >= 3} side="assistant">
                {t("marketing.demo.bubble4")}
              </Bubble>
            </div>
            <div className="mkt-composer-wrap">
              <div className="mkt-composer-modes">
                <span className="is-on">{t("marketing.demo.reply")}</span>
                <span>{t("marketing.demo.internalNote")}</span>
              </div>
              <div className="mkt-composer">
                <Smile size={15} />
                <Paperclip size={15} />
                <em>{t("marketing.demo.composer")}</em>
                <Mic size={15} />
                <Clock size={15} />
                <b>
                  <Send size={13} />
                </b>
              </div>
            </div>
          </section>
          <aside className="mkt-live-context">
            <div className="mkt-context-label">{t("marketing.demo.booking")}</div>
            <div className={`mkt-calendar-card ${stage >= 3 ? "is-confirmed" : ""}`}>
              <div className="mkt-date-chip">
                <b>05</b>
                <span>{t("marketing.demo.monthSep")}</span>
              </div>
              <div>
                <strong>{t("marketing.demo.service")}</strong>
                <span>{t("marketing.demo.withAna")}</span>
              </div>
              <Check size={15} />
            </div>
            <div className="mkt-context-label">{t("marketing.demo.journey")}</div>
            <div className="mkt-journey">
              <JourneyStep done={stage >= 1} label={t("marketing.demo.stepReceived")} />
              <JourneyStep done={stage >= 2} label={t("marketing.demo.stepPicked")} />
              <JourneyStep done={stage >= 3} label={t("marketing.demo.stepConfirmed")} />
              <JourneyStep done={stage >= 4} label={t("marketing.demo.stepReminder")} />
            </div>
          </aside>
        </div>
        <div className={`mkt-success-toast ${stage >= 3 ? "is-visible" : ""}`}>
          <span>
            <Check size={14} />
          </span>
          <div>
            <strong>{t("marketing.demo.toastTitle")}</strong>
            <small>{t("marketing.demo.toastBody")}</small>
          </div>
        </div>
      </div>
    </div>
  );
}

function AppTop() {
  const { t } = useLocale();
  return (
    <div className="mkt-app-top">
      <div className="mkt-window-dots">
        <i />
        <i />
        <i />
      </div>
      <div className="mkt-app-url">app.chatzen.online</div>
      <div className="mkt-app-live">
        <span /> {t("marketing.demo.live")}
      </div>
    </div>
  );
}

function ContactRow({
  active,
  initials,
  name,
  text,
  channel,
  photo,
  online,
}: {
  active?: boolean;
  initials: string;
  name: string;
  text: string;
  channel: Channel;
  photo?: string;
  online?: boolean;
}) {
  return (
    <div className={`mkt-contact-row ${active ? "is-active" : ""}`}>
      <DemoAvatar initials={initials} channel={channel} photo={photo} online={online} />
      <div>
        <strong>{name}</strong>
        <span>{text}</span>
      </div>
    </div>
  );
}

function Bubble({
  visible,
  side,
  children,
}: {
  visible: boolean;
  side: "client" | "assistant";
  children: React.ReactNode;
}) {
  return (
    <div className={`mkt-bubble is-${side} ${visible ? "is-visible" : ""}`}>
      {side === "assistant" && <b className="mkt-ia-tag">IA</b>}
      {children}
    </div>
  );
}

function JourneyStep({ done, label }: { done: boolean; label: string }) {
  return (
    <div className={done ? "is-done" : ""}>
      <span>{done ? <Check size={11} /> : null}</span>
      {label}
    </div>
  );
}

export function BenefitScene({ scene }: { scene: Scene }) {
  if (scene === "conversation") return <ConversationScene />;
  if (scene === "schedule") return <ScheduleScene />;
  if (scene === "kanban") return <KanbanScene />;
  if (scene === "timeline") return <TimelineScene />;
  return <SettingsScene />;
}

function SceneShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mkt-scene-shell">
      <div className="mkt-scene-top">
        <div className="mkt-window-dots">
          <i />
          <i />
          <i />
        </div>
        <span>{title}</span>
      </div>
      <div className="mkt-scene-content">{children}</div>
    </div>
  );
}

function ConversationScene() {
  const { t } = useLocale();
  const { ref, stage } = useDemoStage(3);
  return (
    <div ref={ref}>
      <SceneShell title={t("marketing.demo.sceneLive")}>
        <div className="mkt-mini-person">
          <DemoAvatar initials="MC" photo={FACES.marina} channel="whatsapp" size={34} online />
          <div>
            <b>Marina Costa</b>
            <span>{t("marketing.demo.whatsappNow")}</span>
          </div>
        </div>
        <div className="mkt-mini-channels" aria-hidden>
          <span>
            <ChannelIcon channel="whatsapp" /> WhatsApp
          </span>
          <span>
            <ChannelIcon channel="instagram" /> Instagram
          </span>
          <span>
            <ChannelIcon channel="facebook" /> Facebook
          </span>
        </div>
        <div className="mkt-mini-chat">
          <Bubble visible={stage >= 0} side="client">
            {t("marketing.demo.miniBubble1")}
          </Bubble>
          <Bubble visible={stage >= 1} side="assistant">
            {t("marketing.demo.miniBubble2")}
          </Bubble>
          <div className={`mkt-typing ${stage === 2 ? "is-visible" : ""}`}>
            <i />
            <i />
            <i />
          </div>
          <Bubble visible={stage >= 3} side="assistant">
            {t("marketing.demo.miniBubble3")}
          </Bubble>
        </div>
      </SceneShell>
    </div>
  );
}

function ScheduleScene() {
  const { t } = useLocale();
  const { ref, stage } = useDemoStage(2);
  return (
    <div ref={ref}>
      <SceneShell title={t("marketing.demo.sceneSchedule")}>
        <div className="mkt-calendar-head">
          <i>
            <ChevronLeft size={14} />
          </i>
          <b>{t("marketing.demo.dateSep5")}</b>
          <span>{t("marketing.demo.today")}</span>
        </div>
        <div className="mkt-time-grid">
          {["09:00", "10:00", "11:00", "12:00"].map((time) => (
            <span key={time}>{time}</span>
          ))}
          <div className={`mkt-created-slot ${stage >= 1 ? "is-visible" : ""}`}>
            <strong>{t("marketing.demo.slotMarina")}</strong>
            <small>{t("marketing.demo.slotTime")}</small>
          </div>
        </div>
        <div className={`mkt-inline-confirm ${stage >= 2 ? "is-visible" : ""}`}>
          <Check size={13} /> {t("marketing.demo.slotConfirmed")}
        </div>
      </SceneShell>
    </div>
  );
}

function KanbanScene() {
  const { t } = useLocale();
  const { ref, stage } = useDemoStage(2, 2500);
  const columns = [
    t("marketing.demo.kanbanWaiting"),
    t("marketing.demo.kanbanActive"),
    t("marketing.demo.kanbanBooked"),
  ];
  return (
    <div ref={ref}>
      <SceneShell title={t("marketing.demo.sceneKanban")}>
        <div className="mkt-kanban">
          {columns.map((column, index) => (
            <div className="mkt-kanban-column" key={column}>
              <div>
                <span />
                {column}
              </div>
              {stage === index && (
                <div className="mkt-kanban-card">
                  <DemoAvatar initials="MC" photo={FACES.marina} channel="whatsapp" size={40} />
                  <b>Marina Costa</b>
                  <small>{t("marketing.demo.kanbanMeta")}</small>
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="mkt-transfer-note">
          <UsersRound size={14} /> {t("marketing.demo.kanbanNote")}
        </div>
      </SceneShell>
    </div>
  );
}

function TimelineScene() {
  const { t } = useLocale();
  const { ref, stage } = useDemoStage(3);
  const items = [
    { icon: Check, title: t("marketing.demo.tlConfirmTitle"), detail: t("marketing.demo.tlConfirmDetail") },
    { icon: BellRing, title: t("marketing.demo.tlRemindTitle"), detail: t("marketing.demo.tlRemindDetail") },
    { icon: MessageCircle, title: t("marketing.demo.tlSurveyTitle"), detail: t("marketing.demo.tlSurveyDetail") },
  ];
  return (
    <div ref={ref}>
      <SceneShell title={t("marketing.demo.sceneTimeline")}>
        <div className="mkt-auto-timeline">
          {items.map(({ icon: Icon, title, detail }, index) => (
            <div key={title} className={stage >= index + 1 ? "is-visible" : ""}>
              <span>
                <Icon size={14} />
              </span>
              <div>
                <b>{title}</b>
                <small>{detail}</small>
              </div>
              <em>{index === 0 ? t("marketing.demo.tlSent") : t("marketing.demo.tlAuto")}</em>
            </div>
          ))}
        </div>
      </SceneShell>
    </div>
  );
}

function SettingsScene() {
  const { t } = useLocale();
  const { ref, stage } = useDemoStage(3);
  const rows = [
    [t("marketing.demo.setServices"), t("marketing.demo.setServicesVal")],
    [t("marketing.demo.setPros"), t("marketing.demo.setProsVal")],
    [t("marketing.demo.setHours"), t("marketing.demo.setHoursVal")],
    [t("marketing.demo.setTeam"), t("marketing.demo.setTeamVal")],
  ];
  return (
    <div ref={ref}>
      <SceneShell title={t("marketing.demo.sceneSettings")}>
        <div className="mkt-settings-list">
          {rows.map(([label, value], index) => (
            <div key={label} className={stage >= index ? "is-ready" : ""}>
              <span>
                {index === 0 ? (
                  <Sparkles />
                ) : index === 1 ? (
                  <CircleUserRound />
                ) : index === 2 ? (
                  <Clock3 />
                ) : (
                  <UsersRound />
                )}
              </span>
              <div>
                <b>{label}</b>
                <small>{value}</small>
              </div>
              <Check size={14} />
            </div>
          ))}
        </div>
      </SceneShell>
    </div>
  );
}
