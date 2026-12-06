import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import GuestNavBar from '@/components/GuestNavBar';
import SiteFooter from '@/components/SiteFooter';

type CreditRow = { role: string; names: string };
type CreditSection = { title: string; rows: CreditRow[]; names: string[] };

function readCredits() {
  const [title, ...lines] = readFileSync(join(process.cwd(), 'public', 'credits.md'), 'utf8')
    .split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const sections: CreditSection[] = [{ title: '', rows: [], names: [] }];
  let current = sections[0];
  let role = '';

  // Second-level headings start a team, and third-level headings label its roles.
  for (const line of lines) {
    const heading = /^(#{2,3}) (.+)$/.exec(line);
    if (heading) {
      role = heading[1] === '###' ? heading[2] : '';
      if (!role) {
        current = { title: heading[2], rows: [], names: [] };
        sections.push(current);
      }
      continue;
    }

    const row = /^\*\*([^*]+)\*\*\s*[：:]\s*(.+)$/.exec(line);
    if (row) {
      current.rows.push({ role: row[1], names: row[2] });
    } else if (role) {
      current.rows.push({ role, names: line });
      role = '';
    } else {
      current.names.push(line);
    }
  }

  return { title: title.replace(/^\*\*|\*\*$/g, ''), sections };
}

function Names({ text, centered = false }: { text: string; centered?: boolean }) {
  const names = text.split(/[、，,\s]+/).filter(Boolean);

  return (
    <span
      className={`grid min-w-0 gap-x-1 gap-y-1 ${centered ? 'text-center' : 'text-left'}`}
      style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(4em, 1fr))', columnGap: '1em' }}
    >
      {names.map((name, index) => (
        <span key={index} className="min-w-0 break-words">{name}</span>
      ))}
    </span>
  );
}

export default function CreditsPage() {
  const { title, sections } = readCredits();

  return (
    <div className="festival-backdrop min-h-screen">
      <GuestNavBar />
      <main className="mx-auto max-w-5xl px-3 pb-24 pt-4 sm:px-4 sm:pb-0 sm:pt-20">
        <article className="festival-panel rounded-lg px-5 py-8 text-[#273343] sm:px-12 sm:py-10">
          <header className="mb-8 sm:mb-10">
            <h1 className="text-center text-3xl font-semibold tracking-wide sm:text-4xl">工作人员表</h1>
            <p className="mt-7 border-b border-[#273343]/15 pb-6 text-base leading-relaxed sm:text-xl">{title}</p>
          </header>

          <div className="space-y-9 sm:space-y-12">
            {sections.map((section, sectionIndex) => (
              <section key={section.title || `opening-${sectionIndex}`} aria-label={section.title || '导演与统筹'}>
                {section.title && <h2 className="mb-5 text-center text-xl font-semibold tracking-wide sm:mb-7 sm:text-2xl">{section.title}</h2>}
                {section.rows.length > 0 && (
                  <dl className="space-y-5 sm:space-y-7">
                    {section.rows.map(({ role, names }, index) => (
                      <div key={index} className="grid grid-cols-[7em_minmax(0,1fr)] items-start gap-x-3 text-base leading-relaxed sm:grid-cols-[9em_minmax(0,1fr)] sm:gap-x-5 sm:text-xl">
                        <dt className="font-semibold">{role}</dt>
                        <dd className="min-w-0 text-[#45566a]"><Names text={names} /></dd>
                      </div>
                    ))}
                  </dl>
                )}
                {section.names.map((names, index) => (
                  <p key={index} className="text-center text-base leading-8 text-[#45566a] sm:text-xl sm:leading-9">
                    <Names text={names} centered />
                  </p>
                ))}
              </section>
            ))}
          </div>
        </article>

        <SiteFooter className="mt-4 pb-4 text-[#f1e4d8] drop-shadow-md" />
      </main>
    </div>
  );
}
