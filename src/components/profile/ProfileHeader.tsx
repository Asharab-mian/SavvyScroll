import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  BookOpen,
  Bot,
  Check,
  Clock,
  Edit,
  MessageCircle,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import type {
  FriendshipStatus,
  MutualFriend,
  ProfileRow,
  ProfileStats,
} from "@/hooks/useProfileData";

interface ProfileHeaderProps {
  profile: ProfileRow;
  stats: ProfileStats;
  isOwnProfile: boolean;
  friendshipStatus?: FriendshipStatus;
  mutualFriends?: MutualFriend[];
  mutualFriendCount?: number;
  friendActionLoading?: boolean;
  onEditProfile: () => void;
  onFriendAction: () => void;
  onMessage: () => void;
}

function getInitials(profile: ProfileRow) {
  const name = profile.full_name || profile.display_name || profile.username || "Learner";
  return name
    .trim()
    .split(/\s+/)
    .map((part) => part.charAt(0))
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function initialsOfName(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .map((part) => part.charAt(0))
      .join("")
      .slice(0, 2)
      .toUpperCase() || "L"
  );
}

function isRecentlyActive(lastSeen: string | null) {
  if (!lastSeen) return false;
  return Date.now() - new Date(lastSeen).getTime() < 5 * 60 * 1000;
}

export function ProfileHeader({
  profile,
  stats,
  isOwnProfile,
  friendshipStatus = "none",
  mutualFriends = [],
  mutualFriendCount = 0,
  friendActionLoading = false,
  onEditProfile,
  onFriendAction,
  onMessage,
}: ProfileHeaderProps) {
  const [avatarError, setAvatarError] = useState(false);

  const displayName = profile.full_name || profile.display_name || profile.username || "Learner";
  const handle = profile.username ? `@${profile.username}` : null;
  const online = isRecentlyActive(profile.last_seen);

  const friendLabel =
    friendshipStatus === "accepted"
      ? "Friends"
      : friendshipStatus === "pending"
        ? "Request sent"
        : friendshipStatus === "incoming"
          ? "Accept request"
          : friendshipStatus === "rejected"
            ? "Request declined"
            : friendshipStatus === "blocked"
              ? "Blocked"
              : "Add Friend";

  const friendDisabled =
    friendActionLoading ||
    friendshipStatus === "pending" ||
    friendshipStatus === "accepted" ||
    friendshipStatus === "rejected" ||
    friendshipStatus === "blocked";

  return (
    <header className="px-4 pb-2 pt-8 sm:px-8">
      <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-start sm:gap-10">
        {/* Avatar */}
        <div className="relative shrink-0">
          <Avatar className="h-28 w-28 border border-dusty-rose/70 ring-4 ring-soft-blush sm:h-32 sm:w-32">
            <AvatarImage
              src={profile.avatar_url && !avatarError ? profile.avatar_url : undefined}
              alt={displayName}
              onError={() => setAvatarError(true)}
              className="object-cover"
            />
            <AvatarFallback className="bg-soft-blush font-serif text-3xl font-bold text-muted-rose">
              {getInitials(profile)}
            </AvatarFallback>
          </Avatar>

          {profile.is_ai_bot && (
            <span
              className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-muted-rose text-white"
              title="Knowledge Bot"
            >
              <Bot className="h-4 w-4" />
            </span>
          )}

          {!profile.is_ai_bot && online && (
            <span
              className="absolute bottom-1 right-1 h-4 w-4 rounded-full border-2 border-white bg-muted-rose"
              title="Online now"
            />
          )}
        </div>

        {/* Identity, stats and actions */}
        <div className="w-full min-w-0 flex-1 text-center sm:text-left">
          <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <h1 className="flex items-center justify-center gap-2 font-serif text-2xl font-bold text-matte-black sm:justify-start sm:text-[1.75rem]">
                <span className="truncate">{handle ?? displayName}</span>
                {profile.is_ai_bot && (
                  <span
                    className="flex h-5 w-5 items-center justify-center rounded-full bg-muted-rose text-white"
                    title="Verified Knowledge Bot"
                  >
                    <Check className="h-3 w-3" strokeWidth={3} />
                  </span>
                )}
              </h1>
              {handle && (
                <p className="mt-0.5 truncate text-sm font-medium text-charcoal">{displayName}</p>
              )}
            </div>

            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
              {isOwnProfile ? (
                <Button
                  variant="outline"
                  onClick={onEditProfile}
                  className="w-full gap-2 border-dusty-rose text-muted-rose hover:bg-soft-blush hover:text-muted-rose sm:w-auto"
                >
                  <Edit className="h-4 w-4" />
                  Edit Profile
                </Button>
              ) : (
                <>
                  <Button
                    onClick={onFriendAction}
                    disabled={friendDisabled}
                    variant={friendshipStatus === "accepted" ? "secondary" : "default"}
                    className={cn(
                      "w-full gap-2 sm:w-auto",
                      friendshipStatus === "accepted" &&
                        "bg-soft-blush text-muted-rose hover:bg-soft-blush",
                    )}
                  >
                    {friendshipStatus === "accepted" ? (
                      <UserCheck className="h-4 w-4" />
                    ) : friendshipStatus === "pending" ? (
                      <Clock className="h-4 w-4" />
                    ) : (
                      <UserPlus className="h-4 w-4" />
                    )}
                    {friendLabel}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={onMessage}
                    className="w-full gap-2 border-dusty-rose text-muted-rose hover:bg-soft-blush hover:text-muted-rose sm:w-auto"
                  >
                    <MessageCircle className="h-4 w-4" />
                    Message
                  </Button>
                </>
              )}
            </div>
          </div>

          {profile.current_study_topic && (
            <div className="mt-4 flex items-center justify-center gap-1.5 text-sm text-charcoal sm:justify-start">
              <BookOpen className="h-4 w-4 shrink-0 text-muted-rose" />
              <span className="truncate">
                Currently studying:{" "}
                <span className="font-semibold text-matte-black">
                  {profile.current_study_topic}
                </span>
              </span>
            </div>
          )}

          {profile.study_interests && profile.study_interests.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
              {profile.study_interests.map((interest) => (
                <span
                  key={interest}
                  className="rounded-full border border-dusty-rose/70 bg-soft-blush px-3 py-1 text-xs font-medium text-muted-rose"
                >
                  {interest}
                </span>
              ))}
            </div>
          )}

          {profile.bio && (
            <p className="mx-auto mt-3 max-w-xl whitespace-pre-line text-sm leading-relaxed text-charcoal/90 sm:mx-0">
              {profile.bio}
            </p>
          )}

          {/* Stats */}
          <div className="mt-5 grid grid-cols-3 divide-x divide-hairline-gray overflow-hidden rounded-xl border border-hairline-gray bg-alabaster/70 sm:inline-grid sm:auto-cols-max sm:grid-flow-col">
            {[
              { label: "Posts", value: stats.posts },
              { label: "Friends", value: stats.friends },
              { label: "Knowledge Threads", value: stats.threads },
            ].map((item) => (
              <div key={item.label} className="px-4 py-3 text-center sm:px-6">
                <p className="font-serif text-xl font-bold leading-none text-matte-black">
                  {item.value}
                </p>
                <p className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-gray sm:text-[11px]">
                  {item.label}
                </p>
              </div>
            ))}
          </div>

          {!isOwnProfile && (mutualFriendCount > 0 || friendshipStatus === "accepted") && (
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
              {mutualFriends.length > 0 && (
                <div className="flex -space-x-2">
                  {mutualFriends.map((friend) => {
                    const friendName =
                      friend.full_name || friend.display_name || friend.username || "Learner";
                    return (
                      <Avatar key={friend.id} className="h-6 w-6 border-2 border-white">
                        <AvatarImage
                          src={friend.avatar_url ?? undefined}
                          alt={friendName}
                          className="object-cover"
                        />
                        <AvatarFallback className="bg-soft-blush text-[9px] font-bold text-muted-rose">
                          {initialsOfName(friendName)}
                        </AvatarFallback>
                      </Avatar>
                    );
                  })}
                </div>
              )}
              {mutualFriendCount > 0 && (
                <span className="text-xs text-slate-gray">
                  {mutualFriendCount === 1
                    ? "1 mutual friend"
                    : `${mutualFriendCount} mutual friends`}
                </span>
              )}
              {friendshipStatus === "accepted" && (
                <span className="rounded-full border border-dusty-rose/70 bg-soft-blush px-2.5 py-0.5 text-[11px] font-medium text-muted-rose">
                  Friends
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {isOwnProfile && (
        <p className="mt-4 text-center text-xs text-slate-gray sm:text-left">
          This is how other learners see your profile.{" "}
          <Link to="/feed" className="font-medium text-muted-rose hover:underline">
            Back to feed
          </Link>
        </p>
      )}
    </header>
  );
}
