import ToolCard from "@/components/ToolCard";
import type { AdminModule } from "@/extensions/types";
import { getAccessibleModules } from "@/lib/modules";

const ModuleToolCard = ({ mod }: { mod: AdminModule }) => (
    <ToolCard
        title={mod.title}
        description={mod.description}
        href={mod.href}
        icon={<mod.icon size="lg" />}
    />
);

/** Home-page cards for public modules: shown without waiting for a login or the management API. */
export const PublicModuleToolCards = ({ modules }: { modules: Array<AdminModule> }) =>
    modules.filter((m) => m.requires === 'public').map((mod) => <ModuleToolCard key={mod.id} mod={mod} />);

/** Home-page cards for the other modules in `extensions/registry.ts` that the current user may use. */
const ModuleToolCards = async () => {
    const modules = await getAccessibleModules();
    return modules.filter((m) => m.requires !== 'public').map((mod) => <ModuleToolCard key={mod.id} mod={mod} />);
}

export default ModuleToolCards;
