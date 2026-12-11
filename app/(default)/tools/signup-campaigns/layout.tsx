import { Toaster } from "sonner";
import AppbarBaseForTools from "@/components/navbar/AppbarBaseForTools";
import SignupCampaignsIcon from "@/components/tool-icons/SignupCampaignsIcon";
import { TooltipProvider } from "@/components/ui/tooltip";

export const metadata = {
  title: "Signup campaigns",
  description: "Event flags and welcome boxes for the webapp's signup page.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex min-h-screen flex-col">
        <AppbarBaseForTools
          toolName="Signup campaigns"
          toolIcon={<SignupCampaignsIcon size="md" />}
          isBordered
        />
        <div className="w-full grow bg-[#EDEFF4] px-4 py-6 sm:px-6">
          <div className="mx-auto max-w-6xl space-y-6">{children}</div>
        </div>
        <Toaster position="bottom-right" />
      </div>
    </TooltipProvider>
  );
}
