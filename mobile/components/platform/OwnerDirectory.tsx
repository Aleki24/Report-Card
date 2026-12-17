import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react-native';
import { Text, View } from 'react-native';
import { useApi } from '@/lib/api';
import { useApiQuery } from '@/lib/useApiQuery';
import { errorMessage } from '@/lib/format';
import { fonts, makeStyles, spacing, useTheme } from '@/lib/theme';
import { Button, ButtonRow, Card, ErrorBanner, LoadingView, TextField } from '@/components/ui';
import { directoryUrl, loginLabel, OWNER_PAGE_SIZE, type Directory } from '@shared/owner-directory';
import { BILLING_OWNER_EMAIL, PLATFORM_BILLING_URL, roleName, type PlatformSchoolBilling } from '@shared/school-billing';

export function OwnerVerification({onVerified}:{onVerified:()=>void}) {
    const styles = useStyles();
    const api = useApi();
    const { colors } = useTheme();
    const [sent,setSent] = useState(false);
    const [busy,setBusy] = useState(false);
    const [code,setCode] = useState('');
    const [error,setError] = useState('');
    async function submit(verify:boolean) {
        setBusy(true);
        setError('');
        try {
            await api.post(PLATFORM_BILLING_URL+'/verify',verify ? {action:'verify',code} : {action:'send'});
            if(verify) onVerified();
            else {setSent(true);setCode('');}
        } catch(err) {
            setError(errorMessage(err,'Could not verify email.'));
        } finally {setBusy(false);}
    }
    return <Card style={styles.verify}>
        <View style={styles.icon}><ShieldCheck size={28} color={colors.primary} /></View>
        <Text style={styles.title}>Verify your owner email</Text>
        <Text style={[styles.note,{textAlign:'center'}]}>{sent?'Enter the 8-digit code we sent to':'We’ll send a sign-in code to'}</Text>
        <Text style={[styles.body,{textAlign:'center'}]}>{BILLING_OWNER_EMAIL}</Text>
        {sent && <Text style={styles.note}>Your code expires in 10 minutes. Enter it only here.</Text>}
        {!!error && <ErrorBanner message={error} />}
        {sent && <>
            <TextField label="Email code" value={code} keyboardType="number-pad" onChangeText={v=>setCode(v.replace(/\D/g,'').slice(0,8))} />
            <Button label="Open dashboard" disabled={busy || code.length!==8} onPress={()=>void submit(true)} />
        </>}
        <Button variant={sent?'secondary':'primary'} label={sent?'Send a new code':'Send email code'} disabled={busy} onPress={()=>void submit(false)} />
    </Card>;
}

export function DirectoryPanel({school,close}:{school:PlatformSchoolBilling;close:()=>void}) {
    const styles = useStyles();
    const [search,setSearch] = useState('');
    const [term,setTerm] = useState('');
    const [page,setPage] = useState(0);
    return <View style={styles.list}>
        <Button label="Back to schools" size="sm" variant="secondary" onPress={close} />
        <Text style={styles.name}>{school.schoolName}</Text>
        <TextField label="Search by name or email" value={search} onChangeText={s=>setSearch(s.slice(0,100))} />
        <ButtonRow>
            <Button label="Search" size="sm" onPress={()=>{setTerm(search);setPage(0);}} />
            <Button label="Clear" size="sm" variant="ghost" onPress={()=>{setSearch('');setTerm('');setPage(0);}} />
        </ButtonRow>
        <Results key={directoryUrl(school.schoolId,page,term)} url={directoryUrl(school.schoolId,page,term)} page={page} setPage={setPage}/>
    </View>;
}

function Results({url,page,setPage}:{url:string;page:number;setPage:(value:number)=>void}) {
    const styles = useStyles();
    const {data,error,reload} = useApiQuery<Directory>(url,{private:true});
    if(error) return <ErrorBanner message={error} onRetry={reload}/>;
    if(!data) return <LoadingView/>;
    return <>
        <Text style={styles.note}>{data.total} accounts · Page {page+1} of {Math.max(1,Math.ceil(data.total/OWNER_PAGE_SIZE))}</Text>
        {data.members.map((m,i)=><Card key={i}>
            <Text style={styles.name}>{m.name}</Text>
            <Text selectable style={styles.note}>{m.email || 'No email provided'}</Text>
            <Text style={styles.body}>{roleName(m.role)} · {m.active?'Active':'Inactive'}</Text>
            <Text style={styles.note}>Last sign-in · {loginLabel(m.lastLogin)}</Text>
        </Card>)}
        {!data.members.length && <Text style={styles.note}>No matching users.</Text>}
        <ButtonRow>
            <Button size="sm" label="Previous" disabled={!page} variant="secondary" onPress={()=>setPage(page-1)} />
            <Button size="sm" label="Next" disabled={(page+1)*OWNER_PAGE_SIZE>=data.total} onPress={()=>setPage(page+1)} />
        </ButtonRow>
    </>;
}

const useStyles = makeStyles(colors=>({
    verify:{gap:spacing.sm,marginTop:spacing.lg},
    title:{fontSize:21,fontFamily:fonts.bold,color:colors.foreground,textAlign:'center'},
    icon:{alignSelf:'center',padding:14,borderRadius:16,backgroundColor:colors.primarySoft,marginBottom:spacing.sm},
    list:{gap:spacing.sm,marginTop:spacing.md},
    name:{fontFamily:fonts.bold,color:colors.foreground,fontSize:16},
    note:{fontFamily:fonts.regular,color:colors.muted,fontSize:13,marginVertical:spacing.xs},
    body:{fontFamily:fonts.semibold,color:colors.foreground,fontSize:14},
}));
