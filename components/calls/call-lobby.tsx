"use client";

import { Phone, Video } from "lucide-react";
import { LayeredAvatar } from "@/components/avatar/layered-avatar";
import { CallButtons } from "@/components/calls/call-buttons";
import { GlassCard } from "@/components/glass/glass-card";
import { GradientLink } from "@/components/glass/gradient-button";
import { PageHeader } from "@/components/glass/section-heading";
import { InteractiveCard, StaggerItem, StaggerList } from "@/components/ui/MotionPrimitives";
import { useSession } from "@/lib/mock/session";
import { usePeople } from "@/lib/people-client";

export function CallLobby() {
  const session = useSession();
  const ids = session
    ? Object.entries(session.connections).filter(([, status]) => status === "accepted").map(([id]) => id)
    : [];
  const people = usePeople(ids);

  if (!session) return null;

  return (
    <div>
      <PageHeader
        eyebrow="Live call"
        title="Start an encrypted call."
        description="Voice or video with someone you already connected with. The room itself stays free of menus."
      />
      {!people.length ? (
        <GlassCard className="space-y-4 p-8 text-center">
          <p className="text-sm text-soft">Calls open after a connection. Match on a craving first.</p>
          <GradientLink href="/match">Find a food buddy</GradientLink>
        </GlassCard>
      ) : (
        <StaggerList className="grid gap-4 sm:grid-cols-2">
          {people.map((person) => (
            <StaggerItem key={person.id}>
              <InteractiveCard className="p-5">
                <div className="flex items-center gap-4">
                  <div className="size-16 shrink-0">
                    <LayeredAvatar config={person.avatar} title={person.name} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-heading text-xl">{person.name}</p>
                    <p className="text-xs text-soft">{person.area ? `${person.area}, ` : ""}{person.city}</p>
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between gap-3">
                  <p className="flex items-center gap-2 text-xs text-soft">
                    <Phone className="size-3.5 text-peach" aria-hidden />
                    <Video className="size-3.5 text-peach" aria-hidden />
                    Voice or video
                  </p>
                  <CallButtons personId={person.id} name={person.name} />
                </div>
              </InteractiveCard>
            </StaggerItem>
          ))}
        </StaggerList>
      )}
    </div>
  );
}
