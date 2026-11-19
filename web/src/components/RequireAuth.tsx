"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/lib/auth";
import { Alert, Loading } from "./ui";

export function RequireAuth({ role, children }: { role?: "customer" | "artist"; children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!loading && !user) router.replace(`/login?next=${encodeURIComponent(pathname)}${role === "artist" ? "&role=artist" : ""}`);
  }, [loading, user, router, pathname, role]);

  if (loading || !user) return <Loading />;
  if (role && user.role !== role) {
    return (
      <div className="container-x max-w-xl py-24">
        <Alert tone="warn">This page is for {role} accounts. You are signed in as {user.role}.</Alert>
      </div>
    );
  }
  return <>{children}</>;
}
