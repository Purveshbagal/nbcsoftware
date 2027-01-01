import type { Metadata } from "next";

import { COMPANY_NAME, CONTACT_EMAIL } from "../../contact";

export const metadata: Metadata = {
  title: "Delete your account · NBC Racer (NBC Labs field app)",
};

export default function DeleteAccountPage() {
  const subject = encodeURIComponent("NBC Racer: delete my account");
  const body = encodeURIComponent("Name:\nUsername:\nPhone number:\n\nPlease delete my NBC Racer account and data.");

  return (
    <article>
      <h1>Delete your NBC Racer account</h1>
      <p className="text-muted-foreground">NBC Racer — the {COMPANY_NAME} field employee app (com.nbclabs.nbc_labs_field)</p>

      <h2>How to ask</h2>
      <p>Either:</p>
      <ul>
        <li>
          email <a href={`mailto:${CONTACT_EMAIL}?subject=${subject}&body=${body}`}>{CONTACT_EMAIL}</a> from the
          email address or with the phone number registered to your account, giving your name and username; or
        </li>
        <li>raise a ticket from the Support screen in the app.</li>
      </ul>
      <p>We confirm the request with you and complete it within 30 days.</p>

      <h2>What is deleted</h2>
      <ul>
        <li>Your app login, so you can no longer sign in.</li>
        <li>Your location history (on-duty route points).</li>
        <li>Your profile picture, chat messages and support tickets.</li>
        <li>Device information recorded at sign-in.</li>
      </ul>

      <h2>What is kept, and for how long</h2>
      <p>
        Records {COMPANY_NAME} must keep by law or for accounting — attendance, leave, expense claims, orders
        and visit reports — are kept for up to 8 years and then deleted. They are no longer linked to an app
        login.
      </p>

      <p>Uninstalling the app removes everything it stored on your phone, but does not delete your account.</p>
    </article>
  );
}
