import CaseAdminHeader from "@/components/CaseAdminHeader";
import Login from "@/app/(default)/auth/login/_components/Login";
import { Suspense } from "react";
import { Card } from "@/components/ui/card";
import { connection } from "next/server";
import { isDevLoginEnabled, isEntraLoginEnabled } from "@/utils/dev-login";

export default async function Page() {
    // Render per request, so the login options follow the environment the app runs with, not the one it was built with.
    await connection();
    return (

        <div className="w-full h-screen flex items-center justify-center bg-cover bg-center bg-[url(/images/chart-illustration.png)] p-2">
            <Card
                variant={'opaque'}
                className="w-full h-full sm:h-auto sm:w-[610px]"
            >
                <div className="p-4 sm:p-6 flex flex-col gap-6 justify-center">
                    <CaseAdminHeader />
                    <Suspense fallback={<div>Loading...</div>}>
                        <Login devLogin={isDevLoginEnabled()} entraLogin={isEntraLoginEnabled()} />
                    </Suspense>
                </div>
            </Card>
        </div>
    )
}
