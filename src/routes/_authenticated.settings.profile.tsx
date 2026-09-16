import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ContactAvatar } from "@/features/inbox/contact-avatar";
import {
  SettingsLayout,
  FieldGroup,
  Field,
  inputStyle,
  buttonPrimary,
  buttonSecondary,
} from "@/features/settings/settings-layout";
import { useAuth } from "@/hooks/use-auth";
import { getMyProfile, updateMyProfile } from "@/lib/profile.functions";
import { uploadChatMedia } from "@/lib/chat-media";
import { BUSINESS_TIMEZONES } from "@/i18n/timezones";
import { useLocale } from "@/i18n/locale-provider";

export const Route = createFileRoute("/_authenticated/settings/profile")({
  component: ProfilePage,
});

function ProfilePage() {
  const { t } = useLocale();
  const { user, updatePassword } = useAuth();
  const qc = useQueryClient();
  const isOAuth = !!user?.app_metadata?.provider && user.app_metadata.provider !== "email";

  const getMyProfileFn = useServerFn(getMyProfile);
  const updateMyProfileFn = useServerFn(updateMyProfile);

  const profileQ = useQuery({
    queryKey: ["my-profile"],
    queryFn: () => getMyProfileFn(),
  });

  const [name, setName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [tz, setTz] = React.useState("America/Sao_Paulo");
  const [notifyEmail, setNotifyEmail] = React.useState(true);
  const [notifyPush, setNotifyPush] = React.useState(true);
  const [notifySound, setNotifySound] = React.useState(true);
  const [showPwd, setShowPwd] = React.useState(false);
  const [pwd1, setPwd1] = React.useState("");
  const [pwd2, setPwd2] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [pwdSaving, setPwdSaving] = React.useState(false);
  const [uploadingPhoto, setUploadingPhoto] = React.useState(false);
  const photoInputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    const p = profileQ.data?.profile as
      | {
          full_name?: string | null;
          phone?: string | null;
          user_timezone?: string | null;
          notify_email?: boolean | null;
          notify_push?: boolean | null;
          notify_sound_enabled?: boolean | null;
          avatar_url?: string | null;
        }
      | null
      | undefined;
    if (!p) return;
    setName(p.full_name ?? "");
    setPhone(p.phone ?? "");
    setTz(p.user_timezone ?? "America/Sao_Paulo");
    setNotifyEmail(p.notify_email ?? true);
    setNotifyPush(p.notify_push ?? true);
    setNotifySound(p.notify_sound_enabled ?? true);
  }, [profileQ.data]);

  const avatarUrl = (profileQ.data?.profile?.avatar_url ?? "").trim() || null;

  const handleSave = async () => {
    if (!name.trim()) {
      toast.error(t("profile.nameRequired"));
      return;
    }
    setSaving(true);
    try {
      await updateMyProfileFn({
        data: {
          full_name: name.trim(),
          phone: phone.trim() || null,
          user_timezone: tz,
          notify_email: notifyEmail,
          notify_push: notifyPush,
          notify_sound_enabled: notifySound,
        },
      });
      await qc.invalidateQueries({ queryKey: ["my-profile"] });
      await qc.invalidateQueries({ queryKey: ["profile"] });
      toast.success(t("profile.profileUpdated"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("common.saveError"));
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordUpdate = async () => {
    if (pwd1.length < 6) {
      toast.error(t("profile.passwordMin"));
      return;
    }
    if (pwd1 !== pwd2) {
      toast.error(t("profile.passwordMismatch"));
      return;
    }
    setPwdSaving(true);
    const { error } = await updatePassword(pwd1);
    setPwdSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setPwd1("");
    setPwd2("");
    setShowPwd(false);
    toast.success(t("profile.passwordUpdated"));
  };

  const handlePhoto = async (file: File) => {
    if (!user?.id) {
      toast.error(t("common.sessionExpired"));
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error(t("common.imageMax2mb"));
      return;
    }
    if (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type)) {
      toast.error(t("common.imageTypes"));
      return;
    }
    setUploadingPhoto(true);
    try {
      const { url } = await uploadChatMedia(file, user.id);
      await updateMyProfileFn({ data: { avatar_url: url } });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["my-profile"] }),
        qc.invalidateQueries({ queryKey: ["profile"] }),
      ]);
      toast.success(t("profile.photoUpdated"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("common.uploadFail"));
    } finally {
      setUploadingPhoto(false);
    }
  };

  return (
    <SettingsLayout
      title={t("profile.title")}
      description={t("profile.description")}
      footer={
        <>
          <button
            style={buttonSecondary}
            onClick={() => {
              profileQ.refetch();
              toast(t("common.discarded"));
            }}
          >
            {t("common.cancel")}
          </button>
          <button style={buttonPrimary} onClick={handleSave} disabled={saving}>
            {saving ? t("common.saving") : t("common.save")}
          </button>
        </>
      }
    >
      <FieldGroup label={t("profile.photo")}>
        <div className="flex items-center gap-4">
          <ContactAvatar name={name || user?.email || "?"} avatarUrl={avatarUrl} size={80} />
          <input
            ref={photoInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            style={{ display: "none" }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handlePhoto(file);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            style={buttonSecondary}
            onClick={() => photoInputRef.current?.click()}
            disabled={uploadingPhoto}
            className="flex items-center gap-2"
          >
            {uploadingPhoto ? t("common.sending") : t("profile.changePhoto")}
          </button>
        </div>
      </FieldGroup>

      <FieldGroup label={t("profile.personal")}>
        <Field label={t("profile.fullName")}>
          <input style={inputStyle} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={t("profile.email")} hint={isOAuth ? t("profile.emailOauthHint") : undefined}>
          <input
            style={{ ...inputStyle, opacity: isOAuth ? 0.6 : 1 }}
            value={user?.email ?? ""}
            readOnly
          />
        </Field>
        <Field label={t("profile.phone")}>
          <input
            style={inputStyle}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="(11) 99999-9999"
          />
        </Field>
      </FieldGroup>

      <FieldGroup label={t("profile.security")}>
        <button
          type="button"
          style={buttonSecondary}
          onClick={() => setShowPwd((v) => !v)}
        >
          {showPwd ? t("profile.hidePassword") : t("profile.showPassword")}
        </button>
        {showPwd && (
          <div className="flex flex-col" style={{ gap: 12, marginTop: 8 }}>
            <Field label={t("profile.newPassword")}>
              <input
                style={inputStyle}
                type="password"
                value={pwd1}
                onChange={(e) => setPwd1(e.target.value)}
              />
            </Field>
            <Field label={t("profile.confirmPassword")}>
              <input
                style={inputStyle}
                type="password"
                value={pwd2}
                onChange={(e) => setPwd2(e.target.value)}
              />
            </Field>
            <button
              style={{ ...buttonPrimary, alignSelf: "flex-start" }}
              onClick={handlePasswordUpdate}
              disabled={pwdSaving}
            >
              {pwdSaving ? t("profile.updating") : t("profile.updatePassword")}
            </button>
          </div>
        )}
      </FieldGroup>

      <FieldGroup label={t("profile.prefs")}>
        <Field label={t("profile.timezone")} hint={t("profile.timezoneHint")}>
          <select style={inputStyle} value={tz} onChange={(e) => setTz(e.target.value)}>
            {BUSINESS_TIMEZONES.map((z) => (
              <option key={z.id} value={z.id}>
                {t(z.labelKey)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("profile.notifications")}>
          <div className="flex flex-col" style={{ gap: 8 }}>
            <label className="flex items-center gap-2" style={{ fontSize: 13 }}>
              <input
                type="checkbox"
                checked={notifyEmail}
                onChange={(e) => setNotifyEmail(e.target.checked)}
              />
              {t("profile.notifyEmail")}
            </label>
            <label className="flex items-center gap-2" style={{ fontSize: 13 }}>
              <input
                type="checkbox"
                checked={notifyPush}
                onChange={(e) => setNotifyPush(e.target.checked)}
              />
              {t("profile.notifyPush")}
            </label>
            <label className="flex items-center gap-2" style={{ fontSize: 13 }}>
              <input
                type="checkbox"
                checked={notifySound}
                onChange={(e) => setNotifySound(e.target.checked)}
              />
              {t("profile.notifySound")}
            </label>
          </div>
        </Field>
      </FieldGroup>
    </SettingsLayout>
  );
}
