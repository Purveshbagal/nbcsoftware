import type { Metadata } from "next";

import { COMPANY_NAME, CONTACT_EMAIL, LAST_UPDATED } from "../../contact";

export const metadata: Metadata = {
  title: "Privacy Policy · NBC Racer (NBC Labs field app)",
};

export default function PrivacyPolicyPage() {
  return (
    <article>
      <h1>Privacy Policy</h1>
      <p className="text-muted-foreground">
        NBC Racer — the NBC Labs field employee app (com.nbclabs.nbc_labs_field). Last updated {LAST_UPDATED}.
      </p>

      <h2>Who this app is for</h2>
      <p>
        NBC Racer is a work app for field employees of {COMPANY_NAME}. It is not for the general public:
        you can only sign in with a login that your employer&apos;s administrator created for you. Your
        employer ({COMPANY_NAME}) decides why and how the data below is used and is responsible for it.
      </p>

      <h2>What we collect and why</h2>
      <table>
        <thead>
          <tr>
            <th>Data</th>
            <th>When</th>
            <th>Why</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Precise location (GPS latitude/longitude, accuracy, speed, time)</td>
            <td>
              At punch-in, punch-out and when you record a visit; and continuously while you are on duty
              (from punch-in until punch-out), including when the app is closed or the screen is off.
            </td>
            <td>
              Attendance, verifying visits, and showing your work route and distance travelled to your
              manager. Location is <strong>not</strong> collected after you punch out.
            </td>
          </tr>
          <tr>
            <td>Battery level</td>
            <td>With each on-duty location point</td>
            <td>Explaining gaps in the route (e.g. the phone ran out of charge).</td>
          </tr>
          <tr>
            <td>Name, username, employee details, phone number/email</td>
            <td>Created by your administrator; shown in your profile</td>
            <td>Signing in, one-time password (OTP) verification, and linking your records to you.</td>
          </tr>
          <tr>
            <td>Device model and Android version</td>
            <td>At sign-in</td>
            <td>Security: showing which device a login was used on.</td>
          </tr>
          <tr>
            <td>Work records you enter</td>
            <td>When you use the app</td>
            <td>
              Visits, doctors and firms, orders, leave requests, expense claims, tasks, support tickets and
              chat messages with the office.
            </td>
          </tr>
          <tr>
            <td>Photos and files</td>
            <td>Only when you choose to take or attach one</td>
            <td>Profile picture, expense bills, visit and chat attachments.</td>
          </tr>
        </tbody>
      </table>

      <h2>Permissions the app asks for</h2>
      <ul>
        <li>
          <strong>Location (including &quot;Allow all the time&quot;)</strong> — to record your on-duty route
          while the app is in the background. A notification is shown while tracking is running.
        </li>
        <li>
          <strong>Notifications</strong> — the tracking notification and new chat messages.
        </li>
        <li>
          <strong>Camera / photos</strong> — only when you take or attach a picture.
        </li>
        <li>
          <strong>Ignore battery optimisation</strong> — so that the phone does not stop route recording
          during your duty hours.
        </li>
      </ul>

      <h2>Sharing</h2>
      <p>
        Your data is sent over an encrypted connection (HTTPS) to {COMPANY_NAME}&apos;s servers and is
        visible to authorised staff of {COMPANY_NAME} (for example your manager, HR and administrators). We
        do not sell your data, do not use it for advertising, and do not share it with other companies,
        except service providers that host our servers on our behalf, or where the law requires it.
      </p>

      <h2>Retention</h2>
      <p>
        Records are kept for as long as you are employed and afterwards for as long as {COMPANY_NAME} needs
        them for payroll, accounting and legal obligations. Data saved on the phone (your sign-in session and
        location points waiting to upload) is removed when you sign out or uninstall the app.
      </p>

      <h2>Your choices</h2>
      <ul>
        <li>You can stop location tracking at any time by punching out.</li>
        <li>You can revoke any permission in Android Settings → Apps → NBC Racer → Permissions.</li>
        <li>
          You can ask for your account and data to be deleted: see{" "}
          <a href="/legal/nbc-labs/delete-account">Delete your account</a>.
        </li>
      </ul>

      <h2>Children</h2>
      <p>The app is only for employees and is not directed at children.</p>

      <h2>Contact</h2>
      <p>
        Questions about this policy: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>, or raise a
        ticket from the Support screen in the app.
      </p>
    </article>
  );
}
