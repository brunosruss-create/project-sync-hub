import * as React from "react";
import { HintCallout } from "@/components/field-hint";
import type { OnboardingStepDef } from "@/features/onboarding/onboarding-steps";

export function StepFrame({
  step,
  children,
}: {
  step: OnboardingStepDef;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col" style={{ gap: 16 }}>
      <div>
        <div
          style={{
            fontSize: 11,
            fontWeight: 600,
            letterSpacing: "0.06em",
            textTransform: "uppercase",
            color: "var(--text-muted)",
          }}
        >
          {step.optional ? "Opcional" : "Obrigatório"}
        </div>
        <h2 style={{ fontSize: 22, fontWeight: 600, letterSpacing: "-0.02em", marginTop: 4 }}>
          {step.label}
        </h2>
      </div>
      <div className="grid gap-2">
        <HintCallout>
          <strong>O quê.</strong> {step.what}
        </HintCallout>
        <p style={{ fontSize: 13, color: "var(--text-muted)", lineHeight: 1.55, margin: 0 }}>
          <strong style={{ color: "var(--text-primary)" }}>Por quê.</strong> {step.why}
        </p>
        <p style={{ fontSize: 13, color: "var(--text-muted)", lineHeight: 1.55, margin: 0 }}>
          <strong style={{ color: "var(--text-primary)" }}>Como.</strong> {step.how}
        </p>
      </div>
      {children}
    </div>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col" style={{ gap: 6 }}>
      <span style={{ fontSize: 12, fontWeight: 500 }}>{label}</span>
      {children}
      {hint && (
        <span style={{ fontSize: 11, color: "var(--text-muted)", lineHeight: 1.45 }}>{hint}</span>
      )}
    </label>
  );
}
