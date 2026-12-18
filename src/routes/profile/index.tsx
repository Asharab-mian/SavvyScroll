import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AlertCircle, ExternalLink, LogOut, RefreshCw, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useProfileData } from "@/hooks/useProfileData";
import { ensureProfile } from "@/lib/profileBootstrap";
import {
  EditProfileModal,
  KnowledgeThreadsGrid,
  ProfileHeader,
  ProfileMessage,
  ProfileSkeleton,
} from "@/components/profile";

export const Route = createFileRoute("/profile/")({
  component: MyProfilePage,
  head: () => ({
    meta: [
      { title: "Your Profile — SavvyScroll" },
      { name: "description", content: "Your SavvyScroll profile and knowledge threads." },
    ],
  }),
});

function MyProfilePage() {
  const navigate = useNavigate();
  const { user, loading: authLoading, signOut } = useAuth();
  const { profile, posts, stats, loading, error, notFound, refresh } = useProfileData();

  const [editOpen, setEditOpen] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) {
      void navigate({ to: "/login", replace: true });
    }
  }, [authLoading, user, navigate]);

  const handleSignOut = async () => {
    await signOut();
    await navigate({ to: "/login", replace: true });
  };

  if (authLoading || loading) {
    return <ProfileSkeleton />;
  }

  if (error) {
    return (
      <ProfileMessage
        icon={<AlertCircle className="h-8 w-8" />}
        title="Couldn't load your profile"
        description={error}
      >
        <Button
          variant="outline"
          onClick={() => void refresh()}
          className="gap-2 border-dusty-rose text-muted-rose hover:bg-soft-blush hover:text-muted-rose"
        >
          <RefreshCw className="h-4 w-4" />
          Try again
        </Button>
      </ProfileMessage>
    );
  }

  if (!profile) {
    return (
      <ProfileMessage
        icon={<UserRound className="h-8 w-8" />}
        title={notFound ? "Finish setting up your profile" : "Profile unavailable"}
        description={
          notFound
            ? "We couldn't find a profile connected to your account yet. Create it now to keep your study threads in one place."
            : "Something went wrong while loading your profile."
        }
      >
        {user ? (
          <Button
            onClick={async () => {
              await ensureProfile(user, { force: true });
              await refresh();
            }}
            className="gap-2 bg-brand text-white hover:bg-brand-hover"
          >
            <UserRound className="h-4 w-4" />
            Create my profile
          </Button>
        ) : (
          <Button asChild className="bg-brand text-white hover:bg-brand-hover">
            <Link to="/login">Back to sign in</Link>
          </Button>
        )}
        {user && (
          <Button
            variant="outline"
            onClick={() => void handleSignOut()}
            className="border-dusty-rose text-muted-rose hover:bg-soft-blush hover:text-muted-rose"
          >
            Sign out
          </Button>
        )}
      </ProfileMessage>
    );
  }

  return (
    <>
      <ProfileHeader
        profile={profile}
        stats={stats}
        isOwnProfile
        onEditProfile={() => setEditOpen(true)}
        onFriendAction={() => {}}
        onMessage={() => {}}
      />

      <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-3 sm:px-8">
        <p className="text-xs text-slate-gray">
          Signed in as{" "}
          <span className="font-medium text-charcoal">{user?.email ?? "your account"}</span>
        </p>
        <div className="flex items-center gap-4">
          {profile.username && (
            <Link
              to="/profile/$username"
              params={{ username: profile.username }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-rose hover:underline"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              View public profile
            </Link>
          )}
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-gray transition-colors hover:text-muted-rose"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </div>

      <section className="px-4 pb-2 pt-6 sm:px-8">
        <div className="mb-4 flex items-center justify-between border-t border-hairline-gray pt-6">
          <h2 className="font-serif text-lg font-semibold text-matte-black">Knowledge Threads</h2>
          <span className="text-xs font-medium uppercase tracking-wider text-slate-gray">
            {posts.length} {posts.length === 1 ? "thread" : "threads"}
          </span>
        </div>

        <KnowledgeThreadsGrid
          posts={posts}
          isOwnProfile
          isLoading={loading}
          onChanged={() => void refresh()}
        />
      </section>

      <EditProfileModal
        open={editOpen}
        onOpenChange={setEditOpen}
        profile={profile}
        onSuccess={() => void refresh()}
      />
    </>
  );
}
