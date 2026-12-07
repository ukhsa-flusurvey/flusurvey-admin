import Link from "next/link";
import { Card } from "@/components/ui/card";

interface ToolCardProps {
    title: string;
    description: string;
    href: string;
    icon: React.ReactNode;
}

const ToolCard: React.FC<ToolCardProps> = (props) => {
    return (
        <Link
            href={props.href}
            prefetch={false}
        >
            <Card className="p-3 hover:bg-slate-50 cursor-pointer transition-colors duration-200 ease-in-out">
                <div className="flex gap-4">
                    <div>
                        {props.icon}
                    </div>
                    <div>
                        <h3 className="text-md font-semibold">{props.title}</h3>
                        <p className="text-sm text-neutral-600">{props.description}</p>
                    </div>
                </div>
            </Card>
        </Link>
    )
}

export default ToolCard;
