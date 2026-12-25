import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { Eye, EyeOff } from 'lucide'
import { StateIcon } from '../components/StateIcon'
import { Brand } from '../components/Brand'
import { ExperiencePicker } from '../components/ExperiencePicker'
import { supabase, useAccount } from '../services/account'
import { errorMessage } from '../services/workspace'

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
  const { session, recovery } = useAccount()
  const navigate = useNavigate()
  const [pending, setPending] = useState(false)
  const changing = mode === 'reset' && recovery && session !== null
  const { title, action, description } = changing
    ? { title:'Set a new password', action:'Update password', description:'Choose a new password for your Vertix account.' }
    : content[mode]
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const email = String(form.get('email') ?? '')
    const password = String(form.get('password') ?? '')
    if ((mode === 'signup' || changing) && password !== form.get('confirm')) {
      setMessage('Passwords must match.')
      return
    }
    if (!supabase) {
      setMessage('Authentication is unavailable until Supabase is configured.')
      return
    }
    setPending(true)
    setMessage('')
    try {
      const auth = supabase.auth
      if (changing) {
        const { error } = await auth.updateUser({ password })
        if (error) throw error
        navigate('/workspace', { replace:true })
      } else if (mode === 'login') {
        const { error } = await auth.signInWithPassword({ email, password })
        if (error) throw error
        navigate('/workspace', { replace:true })
      } else if (mode === 'signup') {
        const { data, error } = await auth.signUp({ email, password, options:{ emailRedirectTo:location.origin + '/login' } })
        if (error) throw error
        if (data.session) navigate('/workspace', { replace:true })
        else setMessage('Check your email for a confirmation link.')
      } else {
        const { error } = await auth.resetPasswordForEmail(email, { redirectTo:location.origin + '/reset-password' })
        if (error) throw error
        setMessage('If this account exists, a password reset link will arrive by email.')
      }
    } catch (error) { setMessage(errorMessage(error, 'Sign-in is unavailable.')) }
    finally { setPending(false) }
  }

  return <main className="auth-page">
    <ExperiencePicker />
    <Link to="/" className="brand-link"><Brand /></Link>
    <Link className="text-link auth-back" to="/workspace"><ArrowLeft size={15} /> Back to workspace</Link>
    <section className="panel auth-panel">
      <div className="auth-inner">
        <span className="status-pill"><i /> {supabase ? 'Supabase account' : 'Authentication unavailable'}</span>
        <h1>{title}</h1><p className="muted">{description}</p>
        {mode === 'login' && session && !recovery ? <div className="actions"><Link to="/workspace" className="text-link">Continue to workspace <ArrowRight size={15} /></Link></div> :
        <form key={changing ? 'update' : mode} onSubmit={(event) => { void submit(event) }}>
          {!changing && <label className="stack-field">Email<input name="email" type="email" autoComplete="email" required /></label>}
          {(mode !== 'reset' || changing) && <PasswordField name="password" label="Password" autoComplete={mode === 'signup' || changing ? 'new-password' : 'current-password'} />}
          {(mode === 'signup' || changing) && <PasswordField name="confirm" label="Confirm password" autoComplete="new-password" />}
          <button className="button button-primary" type="submit" disabled={pending}>{action} <ArrowRight size={16} /></button>
        </form>}
        <p className="small muted" role="status">{message}</p>
        <nav className="auth-links" aria-label="Account pages">
          {mode !== 'login' && <Link to="/login" onClick={() => setMessage('')}>Sign in</Link>}
          {mode !== 'signup' && <Link to="/signup" onClick={() => setMessage('')}>Create account</Link>}
          {mode !== 'reset' && <Link to="/reset-password" onClick={() => setMessage('')}>Reset password</Link>}
        </nav>
      </div>
    </section>
  </main>
}
