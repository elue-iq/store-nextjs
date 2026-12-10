// Who is signed in on this phone: the WhatsApp number, the key of their orders, team or customer.

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { claimsOf, confirmCode, freshTokens, sendCode, signOutRemote, type ConfirmResult, type SendResult } from "./cognito";
import { gql } from "./api";
import { visitorId } from "./visitor";

type Auth = {
  status: "loading" | "signedIn" | "signedOut";
  phone: string; // 9647XXXXXXXXX
  owner: string; // sub::username: the key of this customer's orders
  isAdmin: boolean;
  send: (phone: string) => Promise<SendResult>;
  confirm: (code: string) => Promise<ConfirmResult>;
  signOut: () => Promise<void>;
};

const Ctx = createContext<Auth | null>(null);
type Who = { status: Auth["status"]; phone: string; owner: string; isAdmin: boolean };
const OUT: Who = { status: "signedOut", phone: "", owner: "", isAdmin: false };

function whoFrom(idToken: string): Who {
  const c = claimsOf(idToken);
  return { status: "signedIn", phone: c.phone, owner: `${c.sub}::${c.username}`, isAdmin: c.groups.includes("ADMINS") };
}

// «This is me»: makes or updates the customer's record on the server (as the website does).
async function hello(fresh: boolean) {
  try {
    await gql(
      `mutation($visitor:String,$installed:Boolean,$fresh:Boolean){customerHello(visitor:$visitor,installed:$installed,fresh:$fresh)}`,
      { visitor: await visitorId(), installed: true, fresh },
      "user",
    );
  } catch {}
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [who, setWho] = useState<Who>({ ...OUT, status: "loading" });

  useEffect(() => {
    void freshTokens().then((t) => {
      if (!t) return setWho(OUT);
      setWho(whoFrom(t.id));
      void hello(false);
    });
  }, []);

  const send = useCallback((phone: string) => sendCode(phone), []);
  const confirm = useCallback(async (code: string) => {
    const r = await confirmCode(code);
    if (r.result === "ok" && r.tokens) {
      setWho(whoFrom(r.tokens.id));
      void hello(true);
    }
    return r.result;
  }, []);
  const signOut = useCallback(async () => {
    await signOutRemote();
    setWho(OUT);
  }, []);

  const value = useMemo<Auth>(() => ({ ...who, send, confirm, signOut }), [who, send, confirm, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): Auth {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAuth outside AuthProvider");
  return c;
}
