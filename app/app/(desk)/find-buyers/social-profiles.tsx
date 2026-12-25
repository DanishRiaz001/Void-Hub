import { Panel } from "@/components/ui/panel";
import { networkNames } from "@/lib/find-profiles/networks";
import { loadProfiles, type ShownProfile } from "@/lib/find-profiles/view";
import { requireWorkspace } from "@/lib/workspace";
import { KeepFresh } from "./results";
import { SocialButton } from "./social-button";

const outside = "inline-flex min-h-11 items-center break-all font-semibold text-brand underline";

function OutsideLink({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer nofollow" className={outside}>
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

function Profile({ profile }: { profile: ShownProfile }) {
  const { network, profile_url, handle, name, about, email, phone, website, state } = profile;
  return (
    <li className="flex flex-wrap items-start gap-x-6 gap-y-2 border-t border-line py-4.5">
      <div className="min-w-0 flex-1 basis-64">
        <h3 className="text-heading-phone font-semibold">{name}</h3>
        <p className="flex flex-wrap items-center gap-x-2 text-note">
          <span className="text-quiet">{networkNames[network]}</span>
          <OutsideLink href={profile_url}>{network === "instagram" ? `@${handle}` : handle}</OutsideLink>
        </p>
        {about && <p className="text-quiet">{about}</p>}
        {(website || email || phone) && (
          <p className="mt-1 flex flex-wrap items-center gap-x-4 text-note">
            {website && <OutsideLink href={`https://${website}`}>{website}</OutsideLink>}
            {email && <span className="break-all select-all">{email}</span>}
            {phone && <span className="select-all">{phone}</span>}
          </p>
        )}
      </div>
      <p className="text-note font-semibold max-md:basis-full md:w-56">{state}</p>
    </li>
  );
}

/** Public profiles that the web search found for this search. */
export async function SocialProfiles({ searchId }: { searchId: string }) {
  const { supabase, workspace } = await requireWorkspace();
  const { profiles, working, hasRun, problem } = await loadProfiles(supabase, workspace.id, searchId);
  return (
    <Panel>
      {working && <KeepFresh everyMs={4000} />}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-heading-phone font-bold md:text-heading">Found on social pages</h2>
          <p className="mt-1 text-quiet">The app reads only what Google shows. It never opens these pages itself.</p>
        </div>
        <SocialButton searchId={searchId} working={working} />
      </div>
      {working && <p role="status" className="mt-3 rounded-button bg-brand-soft px-4 py-3">Looking for business pages on Instagram, Facebook and LinkedIn.</p>}
      {problem && <p className="mt-3 font-semibold text-danger">{problem}</p>}
      {profiles.length > 0 ? (
        <ul aria-label="Social pages" className="mt-3">
          {profiles.map((profile) => <Profile key={profile.id} profile={profile} />)}
        </ul>
      ) : (
        !working && !problem && (
          <p className="mt-3 text-quiet">
            {hasRun
              ? "No new business pages were found. A page that you already have stays with the search that found it first."
              : "Press Find social pages to look for businesses on Instagram, Facebook and LinkedIn."}
          </p>
        )
      )}
    </Panel>
  );
}
