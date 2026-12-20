import InviteSetup from '@/components/auth/InviteSetup'

export const metadata = {
 title:'Activate account',
 referrer:'no-referrer',
 robots:{index:false,follow:false}
}
export default function AcceptInvitation(){return <InviteSetup/>}