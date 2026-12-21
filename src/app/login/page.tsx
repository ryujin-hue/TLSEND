"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  signInWithPopup,
} from "firebase/auth";
import { getFirebaseAuth } from "@/lib/firebase-client";
import { useAuth } from "@/components/auth-provider";

export default function LoginPage() {
  const router = useRouter();
  const { configError } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function finishSignIn(promise: Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await promise;
      const user = getFirebaseAuth().currentUser;
      if (!user) throw new Error("Sign-in did not return a user.");
      const token = await user.getIdToken(true);
      const response = await fetch("/api/auth/verify", { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) {
        await getFirebaseAuth().signOut();
        if (response.status === 503) throw new Error("Firebase Realtime Database rules are not configured yet. Apply database.rules.json before signing in.");
        throw new Error("This account is not authorized for TLSEND. Use the registered administrator account.");
      }
      router.replace("/");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-slate-950 p-5 text-white">
      <section className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-7 shadow-2xl">
        <h1 className="text-2xl font-black">TLSEND</h1>
        <p className="mt-2 text-sm text-slate-400">Sign in with your authorized Firebase administrator account.</p>
        {configError && <p className="mt-4 rounded-lg bg-amber-950 p-3 text-sm text-amber-200">{configError}</p>}
        {error && <p className="mt-4 rounded-lg bg-red-950 p-3 text-sm text-red-200">{error}</p>}
        <form className="mt-6 space-y-3" onSubmit={(event) => {
          event.preventDefault();
          finishSignIn(signInWithEmailAndPassword(getFirebaseAuth(), email.trim(), password));
        }}>
          <input className="w-full rounded-lg border border-slate-700 bg-slate-800 p-3" type="email" autoComplete="username" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} required />
          <input className="w-full rounded-lg border border-slate-700 bg-slate-800 p-3" type="password" autoComplete="current-password" placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} required />
          <button disabled={busy || !!configError} className="w-full rounded-lg bg-indigo-600 p-3 font-semibold disabled:opacity-50">Sign in with email</button>
        </form>
        <div className="my-4 text-center text-xs text-slate-500">OR</div>
        <button disabled={busy || !!configError} onClick={() => finishSignIn(signInWithPopup(getFirebaseAuth(), new GoogleAuthProvider()))} className="w-full rounded-lg border border-slate-600 p-3 font-semibold disabled:opacity-50">Continue with Google</button>
      </section>
    </main>
  );
}
