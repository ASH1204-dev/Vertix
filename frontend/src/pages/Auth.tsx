import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { Eye, EyeOff } from 'lucide'
import { StateIcon } from '../components/StateIcon'
import { Brand } from '../components/Brand'
import { LightSwitch } from '../components/LightSwitch'
import { supabase, useAccount } from '../services/account'
import './account.css'

type AuthMode = 'login' | 'signup' | 'reset'
const content = {
  login: { title: 'Sign in', action: 'Sign in', description: 'Access your document workspace.' },
  signup: { title: 'Create an account', action: 'Create account', description: 'Set up access to your Vertix workspace.' },
  reset: { title: 'Reset password', action: 'Request reset', description: 'Enter the email associated with your account.' },
}

function PasswordField({ name, label, autoComplete }: {
  name: 'password' | 'confirm'
  label: string
  autoComplete: 'new-password' | 'current-password'
}) {
  const id = useId()
  const [visible, setVisible] = useState(false)
  return <div className="stack-field">
    <label htmlFor={id}>{label}</label>
    <div className="password-control">
      <input id={id} name={name} type={visible ? 'text' : 'password'} autoComplete={autoComplete} minLength={8}
        autoCapitalize="none" spellCheck={false} required />
      <button className="icon-button" type="button" aria-controls={id}
        aria-label={(visible ? 'Hide ' : 'Show ') + label.toLowerCase()} onClick={() => setVisible(value => !value)}>
        <StateIcon icon={visible ? EyeOff : Eye} size={16} />
      </button>
    </div>
  </div>
}

export default function Auth({ mode }: { mode: AuthMode }) {
  const [message, setMessage] = useState('')
  const { session, recovery, ready } = useAccount()
  const route=useLocation()
  const studio = new URLSearchParams(route.search).get('product')==='studio'
  const suffix = studio ? '?product=studio':''
  const [expired] = useState(()=>/error(?:_code|_description)?=/.test(location.search+location.hash))
  const home = {replace:true, state:{cinematic:'ascent'}}
  const navigate = useNavigate()
  const [pending, setPending] = useState(false)
  const changing = mode === 'reset' && recovery && session !== null
  const { title, action, description } = changing
    ? { title:'Set a new password', action:'Update password', description:'Choose a new password for your Vertix account.' }
    : content[mode]
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const email = String(form.get('email') ?? '').trim()
    const password = String(form.get('password') ?? '')
    if ((mode === 'signup' || changing) && password !== form.get('confirm')) {
      setMessage('Passwords must match.')
      return
    }
    if (!supabase) {
      setMessage('Authentication is unavailable in this local preview.')
      return
    }
    setPending(true)
    setMessage('')
    try {
      const auth = supabase.auth
      if (changing) {
        const { error } = await auth.updateUser({ password })
        if (error) throw error
        navigate('/',home)
      } else if (mode === 'login') {
        const { error } = await auth.signInWithPassword({ email, password })
        if (error) throw error
        navigate('/',home)
      } else if (mode === 'signup') {
        const { data, error } = await auth.signUp({ email, password, options:{ emailRedirectTo:location.origin + '/login' } })
        if (error) throw error
        if (data.session) navigate('/',home)
        else setMessage('Check your email for a confirmation link.')
      } else {
        const { error } = await auth.resetPasswordForEmail(email, { redirectTo:location.origin + '/reset-password' })
        if (error) throw error
        setMessage('If this account exists, a password reset link will arrive by email.')
      }
    } catch (error) {
      const code = error && typeof error==='object' && 'code' in error ? String(error.code) : ''
      const feedback:Record<string,string>={
        invalid_credentials:'The email or password did not match. Check both or reset your password.',
        email_not_confirmed:'Confirm your email before signing in. Look for the link in your inbox.',
        email_address_not_authorized:'Email delivery is limited during this preview. You can still continue as a guest.',
        weak_password:'Use a stronger password with a mix of characters.',
        same_password:'Choose a different password.',
        over_email_send_rate_limit:'Too many email requests. Please wait before trying again.',
        over_request_rate_limit:'Please wait a moment before trying again.'
      }
      setMessage(feedback[code] ?? (mode==='login'?'Could not sign in. Check your connection and try again.':'Could not complete this request. Email delivery may be limited. Please try again later.'))
    }
    finally { setPending(false) }
  }

  if(ready && session?.user.email_confirmed_at && !recovery && !session.user.is_anonymous)
    return <Navigate to="/" replace state={home.state}/>
  if(recovery && mode!=='reset')return <Navigate to={'/reset-password'+suffix} replace/>
  return <main className={'account-entry '+(studio?'projector':'herbarium')}>
    <header><Link to="/" className="account-home"><Brand /></Link><LightSwitch/></header>
    <section className="account-plate" aria-label={studio?'Presentation Studio':'Document Extraction'}>
      {studio ? <><span>Presentation</span><i>Studio</i><img src="/studio/folio.webp" alt=""/></> :
        <><div className="folio-cover"><img src="/botanical/maidenhair.webp" alt=""/><span>Document<br/><i>Extraction</i></span></div></>}
    </section>
    <section className="account-desk">
      <div className="account-form">
        <Link className="account-back" to={studio?'/presentations':'/workspace/new'}><ArrowLeft size={15}/> {studio?'Presentation Studio':'Document Extraction'}</Link>
        <h1>{title}</h1>
        <p>{mode==='login'?(studio?'Return to your creative workspace.':'Open your private archive and saved documents.'):description}</p>
        {!ready ? <p role="status">Checking your session…</p> :
        <form key={changing ? 'update' : mode} onSubmit={(event) => { void submit(event) }}>
          {!changing && <label className="stack-field">Email<input name="email" type="email" autoComplete="email" required /></label>}
          {(mode !== 'reset' || changing) && <PasswordField name="password" label="Password" autoComplete={mode === 'signup' || changing ? 'new-password' : 'current-password'} />}
          {(mode === 'signup' || changing) && <PasswordField name="confirm" label="Confirm password" autoComplete="new-password" />}
          <button className="button button-primary" type="submit" disabled={pending}>{pending?'One moment…':action} <ArrowRight size={16} /></button>
        </form>}
        <p className="small muted" role="status">{message || (expired?'This link is invalid or expired. Request a fresh link.':!supabase?'Accounts are unavailable in this local preview.':'')}</p>
        <nav className="auth-links" aria-label="Account pages">
          {mode !== 'login' && <Link to={'/login'+suffix} onClick={() => setMessage('')}>Sign in</Link>}
          {mode !== 'signup' && <Link to={'/signup'+suffix} onClick={() => setMessage('')}>Create account</Link>}
          {mode !== 'reset' && <Link to={'/reset-password'+suffix} onClick={() => setMessage('')}>Reset password</Link>}
        </nav>
        {!changing && <Link className="account-guest" to={studio?'/presentations':'/workspace/new'}>Continue as guest <ArrowRight size={16}/></Link>}
      </div>
    </section>
  </main>
}
