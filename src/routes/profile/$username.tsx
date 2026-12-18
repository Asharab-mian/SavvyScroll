import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { AlertCircle, RefreshCw, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useProfileData } from "@/hooks/useProfileData";
import { acceptIncomingRequest, sendFriendRequest } from "@/lib/friends";
import {
  EditProfileModal,
  KnowledgeThreadsGrid,
  ProfileHeader,
  ProfileMessage,
  ProfileSkeleton,
} from "@/components/profile";
import { toast } from "sonner";

export const Route = createFileRoute("/profile/$username")({
  component: PublicProfilePage,
  head: ({ params }) => ({
    meta: [
      { title: `@${params.username} — SavvyScroll` },
      {
        name: "description",
        content: `Follow @${params.username}'s knowledge threads and study progress on SavvyScroll.`,
      },
    ],
  }),
});

function PublicProfilePage() {
  const { username } = Route.useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const {
    profile,
    posts,
    stats,
    isOwnProfile,
    friendshipStatus,
    mutualFriends,
    mutualFriendCount,
    loading,
    error,
    notFound,
    refresh,
    setFriendshipStatus,
  } = useProfileData(username);

  const [editOpen, setEditOpen] = useState(false);
  const [friendActionLoading, setFriendActionLoading] = useState(false);

  const handleFriendAction = async () => {
    if (!user || !profile || friendActionLoading) return;
    if (
      friendshipStatus === "accepted" ||
      friendshipStatus === "pending" ||
      friendshipStatus === "rejected" ||
      friendshipStatus === "blocked"
    ) {
      return;
    }

    setFriendActionLoading(true);
    try {
      if (friendshipStatus === "incoming") {
        await acceptIncomingRequest(user.id, profile.id);
        setFriendshipStatus("accepted");
        toast.success("Friend request accepted.");
      } else {
        await sendFriendRequest(user.id, profile.id);
        setFriendshipStatus("pending");
        toast.success("Friend request sent.");
      }

      await refresh();
    } catch (actionError) {
      console.error("Friend action error:", actionError);
      const code =
        typeof actionError === "object" && actionError && "code" in actionError
          ? String(actionError.code)
          : "";

      if (code === "23505") {
        toast.info("A friend request already exists.");
        await refresh();
      } else if (code === "42501") {
        toast.error("You don't have permission to send friend requests.");
      } else {
        toast.error("Couldn't send the friend request. Please try again.");
      }
    } finally {
      setFriendActionLoading(false);
    }
  };

  if (loading) {
    return <ProfileSkeleton />;
  }

  if (error) {
    return (
      <ProfileMessage
        icon={<AlertCircle className="h-8 w-8" />}
        title="Couldn't load this profile"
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

  if (notFound || !profile) {
    return (
      <ProfileMessage
        icon={<UserRound className="h-8 w-8" />}
        title="Profile not found"
        description={`We couldn't find a learner with the username @${username}. Check the spelling or explore the feed instead.`}
      >
        <Button asChild className="bg-brand text-white hover:bg-brand-hover">
          <Link to="/feed">Back to feed</Link>
        </Button>
      </ProfileMessage>
    );
  }

  return (
    <>
      <ProfileHeader
        profile={profile}
        stats={stats}
        isOwnProfile={isOwnProfile}
        friendshipStatus={friendshipStatus}
        mutualFriends={mutualFriends}
        mutualFriendCount={mutualFriendCount}
        friendActionLoading={friendActionLoading}
        onEditProfile={() => setEditOpen(true)}
        onFriendAction={() => void handleFriendAction()}
        onMessage={() => void navigate({ to: "/messages/$userId", params: { userId: profile.id } })}
      />

      <section className="px-4 pb-2 pt-6 sm:px-8">
        <div className="mb-4 flex items-center justify-between border-t border-hairline-gray pt-6">
          <h2 className="font-serif text-lg font-semibold text-matte-black">Knowledge Threads</h2>
          <span className="text-xs font-medium uppercase tracking-wider text-slate-gray">
            {posts.length} {posts.length === 1 ? "thread" : "threads"}
          </span>
        </div>

        <KnowledgeThreadsGrid
          posts={posts}
          isOwnProfile={isOwnProfile}
          onChanged={() => void refresh()}
        />
      </section>

      {isOwnProfile && (
        <EditProfileModal
          open={editOpen}
          onOpenChange={setEditOpen}
          profile={profile}
          onSuccess={() => void refresh()}
        />
      )}
    </>
  );
}
