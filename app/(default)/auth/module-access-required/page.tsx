import AccessRequiredCard from "@/components/AccessRequiredCard";


export default function Page() {
    return (
        <AccessRequiredCard title="Access Required">
            You tried to open a tool that your account has no access to.
            Ask an admin to give you access, or log in with another account.
        </AccessRequiredCard>
    );
}
