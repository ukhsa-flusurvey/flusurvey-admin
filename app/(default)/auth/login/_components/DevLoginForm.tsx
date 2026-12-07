'use client';

import React, { useState, useTransition } from 'react';
import { signIn } from 'next-auth/react';
import { KeyRound } from 'lucide-react';
import LoadingButton from '@/components/loading-button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface DevLoginFormProps {
    callbackUrl: string;
}

// Shown only when DEV_LOGIN_USERS is set (see utils/dev-login.ts).
const DevLoginForm: React.FC<DevLoginFormProps> = ({ callbackUrl }) => {
    const [error, setError] = useState<string | undefined>();
    const [isPending, startTransition] = useTransition();

    const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        setError(undefined);
        startTransition(async () => {
            const result = await signIn('dev-login', {
                email: data.get('email'),
                password: data.get('password'),
                redirect: false,
            });
            if (!result || result.error) {
                setError(result?.error === 'CredentialsSignin'
                    ? 'Wrong email or password.'
                    : 'Could not sign in: the management API did not accept the login. Is it running?');
                return;
            }
            // Only within this app, so the login can't send anyone elsewhere.
            const target = new URL(callbackUrl, window.location.origin);
            window.location.href = target.origin === window.location.origin ? target.href : '/';
        });
    };

    return (
        <form onSubmit={onSubmit} className='flex flex-col gap-3 rounded-md border border-dashed border-amber-500 p-4'>
            <p className='text-sm text-muted-foreground'>
                Development login: on because DEV_LOGIN_USERS is set.
            </p>
            <div className='flex flex-col gap-1.5'>
                <Label htmlFor='dev-login-email'>Email</Label>
                <Input id='dev-login-email' name='email' type='email' autoComplete='username' required />
            </div>
            <div className='flex flex-col gap-1.5'>
                <Label htmlFor='dev-login-password'>Password</Label>
                <Input id='dev-login-password' name='password' type='password' autoComplete='current-password' required />
            </div>
            {error && <p className='text-sm text-destructive'>{error}</p>}
            <LoadingButton isLoading={isPending} type='submit' variant='outline' className='w-full'>
                <KeyRound className='size-5' />
                Login with email and password
            </LoadingButton>
        </form>
    );
};

export default DevLoginForm;
