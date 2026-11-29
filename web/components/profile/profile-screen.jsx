"use client";
import { useState, useEffect } from "react";
import { UserRound, LockKeyhole, Check, Mail, Building2 } from "lucide-react";
import { api, command } from "../../lib/client";
import { useWorkspace } from "../layout/workspace-provider";
import {
  PageMotion,
  SectionHeading,
  ErrorText,
  Skeleton,
} from "../ui/primitives";
export function ProfileScreen() {
  const { refresh, setUser } = useWorkspace(),
    [profile, setProfile] = useState(null),
    [error, setError] = useState(""),
    [saved, setSaved] = useState(false),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    api("profile")
      .then(setProfile)
      .catch((e) => setError(e.message));
  }, []);
  return (
    <PageMotion>
      <SectionHeading
        eyebrow="MAKE YOURSELF AT HOME"
        title="Profile"
        description="A few details about the person behind the business."
      />
      <div className="profile-layout">
        <section className="profile-summary panel">
          <span className="profile-avatar">
            {profile?.name
              ?.split(" ")
              .map((n) => n[0])
              .slice(0, 2)
              .join("") || "D"}
          </span>
          <h2>{profile?.name || "Your profile"}</h2>
          <p>{profile?.email}</p>
          <span className="private-badge">
            <LockKeyhole size={13} />
            Private workspace
          </span>
          <div className="profile-privacy">
            <LockKeyhole size={20} />
            <strong>Your documents stay yours.</strong>
            <p>
              Files, conversations, and source evidence are only available to
              your signed-in account.
            </p>
          </div>
        </section>
        <section className="profile-form panel">
          <h2>Your details</h2>
          <p className="muted">This is how you’ll appear in your workspace.</p>
          {profile ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setError("");
                setSaved(false);
                setBusy(true);
                try {
                  const result = await command(
                    "profile",
                    "PATCH",
                    Object.fromEntries(new FormData(e.currentTarget)),
                  );
                  setProfile((p) => ({ ...p, ...result }));
                  setUser((u) => ({ ...u, name: result.name }));
                  setSaved(true);
                  refresh();
                } catch (e) {
                  setError(e.message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <label>
                Full name
                <input
                  name="name"
                  defaultValue={profile.name}
                  required
                  maxLength={200}
                />
              </label>
              <label>
                Email address
                <input value={profile.email} disabled />
              </label>
              <label>
                Business or company
                <input
                  name="company"
                  defaultValue={profile.company}
                  maxLength={200}
                  placeholder="Your business name"
                />
              </label>
              <ErrorText error={error} />
              <div className="profile-save">
                <button className="primary" disabled={busy}>
                  {busy ? "Saving…" : "Save profile"}
                </button>
                {saved && (
                  <span role="status">
                    <Check size={15} />
                    Profile saved
                  </span>
                )}
              </div>
            </form>
          ) : (
            <Skeleton rows={3} />
          )}
        </section>
      </div>
    </PageMotion>
  );
}
