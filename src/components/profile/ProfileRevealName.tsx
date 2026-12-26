import { cn } from "@/lib/utils";
import type { ProfileCardRevealPhase } from "@/hooks/useProfileCardReveal";

export function ProfileRevealName({
  name,
  phase,
}: {
  name: string;
  phase: ProfileCardRevealPhase;
}) {
  if (phase === "idle") return name;

  return (
    <span
      className={cn(
        "profile-name-reveal",
        phase === "play" && "profile-name-reveal--in"
      )}
    >
      {name}
    </span>
  );
}
