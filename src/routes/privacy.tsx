import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy — SA Connect" },
      { name: "description", content: "How SA Connect collects, uses, and protects your data." },
      { property: "og:title", content: "Privacy Policy — SA Connect" },
      { property: "og:description", content: "How SA Connect collects, uses, and protects your data." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PrivacyPage,
});

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="font-display text-base font-bold">{title}</h2>
      <div className="mt-2 space-y-2 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </section>
  );
}

function PrivacyPage() {
  return (
    <div className="mx-auto min-h-dvh w-full max-w-2xl px-4 py-10">
      <div className="glass rounded-3xl p-7">
        <h1 className="font-display text-2xl font-bold">Privacy Policy</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          SA Connect · Last updated 16 December 2026
        </p>
        <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
          SA Connect is a messaging and social app. This policy explains what data we collect,
          why we collect it, and the choices you have. We do not sell your personal data.
        </p>

        <Section title="Data we collect">
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <strong>Account information:</strong> your email address and profile details you
              provide (such as your name, username, and profile photo). If you sign in with
              Google, we receive your Google account email address and basic profile information
              from Google to create and secure your account.
            </li>
            <li>
              <strong>Messages:</strong> private chats are end-to-end encrypted, so message
              content is encrypted on your device and only the people in the conversation can
              read it.
            </li>
            <li>
              <strong>Media:</strong> photos, videos, voice notes, and files you choose to send
              or post, stored so they can be delivered to the people you share them with.
            </li>
            <li>
              <strong>Contacts:</strong> if you grant contacts permission, contacts are used on
              your device to help you find people you know on SA Connect. We do not upload your
              address book to sell or share it.
            </li>
            <li>
              <strong>Location:</strong> only when you choose to share your location in a chat or
              post. We do not track your location in the background.
            </li>
            <li>
              <strong>Camera and microphone:</strong> only when you take a photo, record a voice
              or video message, or make a voice or video call.
            </li>
            <li>
              <strong>Technical data:</strong> basic device and app information needed to operate
              the service, deliver notifications, and keep accounts secure.
            </li>
          </ul>
        </Section>

        <Section title="How we use your data">
          <p>
            We use your data only to provide SA Connect: creating your account, delivering
            messages and calls, showing your posts to the people you choose, sending
            notifications you have enabled, and protecting the service against abuse. We do not
            sell your personal data, and we do not use your private messages for advertising.
          </p>
        </Section>

        <Section title="Sharing">
          <p>
            Your content is shared only with the people you send it to or choose as your
            audience. We use service providers (such as hosting and database infrastructure) to
            run SA Connect; they process data only on our behalf to operate the service. We may
            disclose information if required by law.
          </p>
        </Section>

        <Section title="Data retention and deletion">
          <p>
            We keep your account data while your account is active. You can delete your account
            at any time from within the app (Settings), or by emailing us at{" "}
            <a className="underline" href="mailto:sqaagency@gmail.com">
              sqaagency@gmail.com
            </a>{" "}
            from your account email address. When your account is deleted, your profile and
            account data are removed from our systems; messages you sent may remain visible to
            the people who received them, as with any messaging service.
          </p>
        </Section>

        <Section title="Your choices">
          <p>
            You can review and update your profile in the app, control notification and privacy
            settings, and revoke device permissions (contacts, location, camera, microphone) at
            any time in your device settings. Revoking a permission may disable the related
            feature.
          </p>
        </Section>

        <Section title="Children">
          <p>SA Connect is not directed at children under 13, and we do not knowingly collect data from them.</p>
        </Section>

        <Section title="Changes to this policy">
          <p>
            If we make material changes to this policy, we will update this page and revise the
            date above.
          </p>
        </Section>

        <Section title="Contact">
          <p>
            Questions about this policy or your data:{" "}
            <a className="underline" href="mailto:sqaagency@gmail.com">
              sqaagency@gmail.com
            </a>
          </p>
        </Section>

        <p className="mt-8 text-sm">
          <Link to="/auth" className="underline">
            Back to sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
