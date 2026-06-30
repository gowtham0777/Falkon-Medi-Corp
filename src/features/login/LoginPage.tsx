import { z } from "zod/v3";
import { useAuth } from "@/app/auth/AuthContext";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { useZodForm } from "@/shared/forms/useZodForm";

const loginSchema = z.object({
  email: z.string().trim().min(1, "Email is required").email("Enter a valid email address"),
  password: z.string().min(1, "Password is required")
});

type LoginFormValues = z.infer<typeof loginSchema>;

export function LoginPage() {
  const { authError, signIn } = useAuth();
  const {
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
    setError
  } = useZodForm(loginSchema, {
    defaultValues: {
      email: "",
      password: ""
    }
  });

  async function onSubmit(values: LoginFormValues) {
    try {
      await signIn(values.email, values.password);
    } catch {
      setError("root", {
        message: "Invalid email or password."
      });
    }
  }

  return (
    <main className="min-h-screen bg-[#f6f0e5]">
      <section className="grid min-h-screen lg:grid-cols-[0.88fr_1.12fr]">
        <div className="relative hidden overflow-hidden lg:flex">
          <div className="absolute inset-0 bg-[#ffde21]" />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,_rgba(255,247,186,0.45),_transparent_38%),linear-gradient(180deg,rgba(255,255,255,0.08),rgba(168,119,34,0.08))]" />
          <div className="absolute inset-y-0 right-0 w-px bg-[#243f93]/12" />

          <div className="relative z-10 flex w-full items-center justify-center p-16">
            <div className="text-center text-[#243f93]">
              <img
                src="/702dc46de08e473e8edad52314cca888-removebg-preview.png"
                alt="Falkon Medi Corp logo"
                className="mx-auto w-full max-w-[25rem] drop-shadow-[0_12px_24px_rgba(36,63,147,0.14)]"
              />
              <p className="mt-6 text-[clamp(3.1rem,5vw,4.8rem)] leading-none tracking-[0.16em] [font-family:'Cinzel',serif]">
                FALKON
              </p>
              <p className="mt-4 text-[clamp(1.7rem,2.7vw,2.6rem)] font-semibold leading-none tracking-[0.22em] [font-family:'Cinzel',serif]">
                MEDI CORP
              </p>
            </div>
          </div>
        </div>

        <div className="relative flex items-center justify-center overflow-hidden px-6 py-10 sm:px-10 lg:px-16">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,_rgba(236,208,129,0.16),_transparent_24%),linear-gradient(180deg,_#fffdfa_0%,_#f8f3ea_100%)]" />
          <div className="absolute left-10 top-10 hidden h-24 w-24 rounded-full bg-[#f7df9b]/50 blur-3xl sm:block" />
          <div className="absolute bottom-10 right-10 hidden h-32 w-32 rounded-full bg-[#ead9b5]/50 blur-3xl sm:block" />

          <section className="relative z-10 w-full max-w-xl">
            <div className="mx-auto w-full rounded-[2rem] border border-[#dcc9a0]/60 bg-white/92 p-8 shadow-[0_24px_80px_rgba(83,60,18,0.10)] backdrop-blur xl:p-10">
              <div className="flex items-center gap-4 lg:hidden">
                <div className="flex size-12 items-center justify-center rounded-2xl bg-[#b88a2f] text-base font-semibold text-white shadow-lg shadow-[#d1aa58]/25">
                  MD
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.28em] text-[#8a6929]">
                    Medical Distribution ERP
                  </p>
                  <p className="mt-1 text-sm text-[#7b6a4d]">
                    Sign in to continue your billing operations.
                  </p>
                </div>
              </div>

              <div className="mt-8 lg:mt-0">
                <p className="text-sm font-semibold uppercase tracking-[0.3em] text-[#9b7936] [font-family:'Manrope',sans-serif]">
                  Secure Login
                </p>
                <h2 className="mt-3 text-3xl font-semibold leading-tight text-[#1f1b14] sm:text-4xl [font-family:'Manrope',sans-serif]">
                  Sign in to your workspace
                </h2>
                <p className="mt-3 max-w-md text-sm leading-6 text-[#75664c] sm:text-base [font-family:'Manrope',sans-serif]">
                  Continue with your existing account credentials.
                </p>
              </div>

              <form
                className="mt-10 space-y-6"
                onSubmit={(event) => void handleSubmit(onSubmit)(event)}
              >
                <FormField
                  label="Email"
                  htmlFor="email"
                  error={errors.email?.message}
                  className="space-y-3"
                >
                  <Input
                    id="email"
                    type="email"
                    autoFocus
                    autoComplete="email"
                    disabled={isSubmitting}
                    aria-invalid={Boolean(errors.email)}
                    className="h-14 rounded-2xl border-[#dfd2b8] bg-[#fcfaf5] px-4 text-base text-[#241e14] shadow-inner shadow-[#efe5d3]/80 placeholder:text-[#a18f73] focus:border-[#b88a2f] focus:bg-white [font-family:'Manrope',sans-serif]"
                    placeholder="Enter your email"
                    {...register("email")}
                  />
                </FormField>

                <FormField
                  label="Password"
                  htmlFor="password"
                  error={errors.password?.message}
                  className="space-y-3"
                >
                  <Input
                    id="password"
                    type="password"
                    autoComplete="current-password"
                    disabled={isSubmitting}
                    aria-invalid={Boolean(errors.password)}
                    className="h-14 rounded-2xl border-[#dfd2b8] bg-[#fcfaf5] px-4 text-base text-[#241e14] shadow-inner shadow-[#efe5d3]/80 placeholder:text-[#a18f73] focus:border-[#b88a2f] focus:bg-white [font-family:'Manrope',sans-serif]"
                    placeholder="Enter your password"
                    {...register("password")}
                  />
                </FormField>

                {errors.root?.message || authError ? (
                  <p className="rounded-2xl border border-danger/20 bg-red-50 px-4 py-3 text-sm text-danger [font-family:'Manrope',sans-serif]">
                    {errors.root?.message ?? authError}
                  </p>
                ) : null}

                <Button
                  type="submit"
                  className="h-14 w-full rounded-2xl bg-[linear-gradient(135deg,#b8872e_0%,#d7ab49_52%,#e9c96a_100%)] text-base font-semibold text-[#24180a] shadow-[0_18px_40px_rgba(193,148,52,0.28)] hover:bg-[linear-gradient(135deg,#a77722_0%,#c99832_52%,#deb44f_100%)] [font-family:'Manrope',sans-serif]"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? "Signing in" : "Sign In"}
                </Button>
              </form>
            </div>
          </section>
        </div>
      </section>
    </main>
  );
}
