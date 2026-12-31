// /legal: the legal notice (in Austrian terms the Impressum and the disclosure under section 25
// of the Mediengesetz), privacy, the research-use status, and the licence and warranty. These
// parts and nothing more; no street address (the owner's decision), no promotional sentence.
import SitePage from '@/components/SitePage';
import { AUTHOR_URL, DSB_URL, GITHUB_PRIVACY_URL, LICENSE_URL, VERCEL_PRIVACY_URL } from '@/components/links';
import { CONTACT_EMAIL } from '@/components/site';
import { pageMetadata } from '@/components/siteMeta';
import { LEGAL_DESCRIPTION, LEGAL_PURPOSE, LEGAL_TITLE } from '@/components/sitePages';

export const metadata = pageMetadata({ title: LEGAL_TITLE, description: LEGAL_DESCRIPTION, path: '/legal' });

const mail = <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>;

export default function Legal() {
  return (
    <SitePage>
      <h1>Legal notice and privacy</h1>

      <h2 id="legal-notice">Legal notice</h2>
      <h3>Impressum and disclosure under section 25 of the Mediengesetz (Austria)</h3>
      <p>{LEGAL_PURPOSE}</p>
      <ul>
        <li>
          Media owner and publisher:{' '}
          <a href={AUTHOR_URL} target="_blank" rel="noopener noreferrer">
            Reza Motaghi
          </a>
        </li>
        <li>Vienna, Austria</li>
        <li>Contact: {mail}</li>
      </ul>

      <h2 id="privacy">Privacy</h2>
      <p>
        The viewer reads the scans you open in the tab and sends the files nowhere, and the marks you make on them stay in
        your browser. The site sets no cookies and has no accounts.
      </p>
      <p>
        Your settings and marks are kept in your browser&apos;s own storage on your device. Clearing this site&apos;s data in
        the browser removes them.
      </p>
      <p>
        The site is hosted by Vercel Inc. To deliver it, Vercel processes your IP address and the details of each request, in
        the United States among other places, under the EU-US Data Privacy Framework and, where required, standard contractual
        clauses, as its own{' '}
        <a href={VERCEL_PRIVACY_URL} target="_blank" rel="noopener noreferrer">
          privacy policy
        </a>{' '}
        states, and keeps aggregate visit counts without cookies or tracking of individuals. The desktop app&apos;s installers are downloaded from GitHub, which handles those requests under its own{' '}
        <a href={GITHUB_PRIVACY_URL} target="_blank" rel="noopener noreferrer">
          privacy statement
        </a>
        .
      </p>
      <p>
        The optional agent is off until you switch it on. When you do, your prompts, snapshots of the view and the
        viewer&apos;s state go directly from your browser to the model provider you chose, under your own account with that
        provider, or to a model server on your own computer; this site receives nothing. The state includes the scan&apos;s
        display label, built from the names of the folder and file you opened, and the names of your saved views.
      </p>
      <p>
        Under the GDPR you have the right of access, rectification, erasure, restriction of processing, data portability and
        objection, where they apply. You also have the right to lodge a complaint with the Austrian data protection authority,
        the Datenschutzbehörde (
        <a href={DSB_URL} target="_blank" rel="noopener noreferrer">
          dsb.gv.at
        </a>
        ).
      </p>
      <p>Write to {mail} about any of this.</p>

      <h2 id="research-software">Research software</h2>
      <p>
        CBCTScope is research software and not a medical device. It displays and navigates images and produces no findings,
        interpretations or diagnoses.
      </p>

      <h2 id="licence">Licence and warranty</h2>
      <p>
        CBCTScope is licensed under the{' '}
        <a href={LICENSE_URL} target="_blank" rel="noopener noreferrer">
          GNU Affero General Public License, version 3 or later
        </a>{' '}
        (AGPL-3.0-or-later). It is provided without warranty, as the licence states.
      </p>
    </SitePage>
  );
}
