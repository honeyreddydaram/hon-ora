


import { useEffect, useState } from 'react'
import './App.css'
import { supabase } from './supabase'

function App() {
  const [user, setUser] = useState(null)
  const [authMode, setAuthMode] = useState('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [authLoading, setAuthLoading] = useState(true)
  const [authError, setAuthError] = useState(null)

  const [profile, setProfile] = useState(null)
  const [profileLoading, setProfileLoading] = useState(true)
  const [profileError, setProfileError] = useState(null)

  const [tasks, setTasks] = useState([])
  const [text, setText] = useState('')
  const [filter, setFilter] = useState('all')
  const [isLoading, setIsLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState(null)
  const [view, setView] = useState('todos')

  useEffect(() => {
    let isCancelled = false

    const loadUser = async () => {
      setAuthLoading(true)
      setAuthError(null)

      const {
        data: { user },
        error,
      } = await supabase.auth.getUser()

      if (isCancelled) return

      if (error) {
        console.error(error)
        setAuthError('Could not check session. Please refresh.')
      } else {
        setUser(user ?? null)
      }

      setAuthLoading(false)
    }

    loadUser()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (isCancelled) return
      setUser(session?.user ?? null)
      if (!session) {
        setTasks([])
        setText('')
        setProfile(null)
      }
    })

    return () => {
      isCancelled = true
      subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!user) {
      setTasks([])
      setProfile(null)
      setIsLoading(false)
      setProfileLoading(false)
      return
    }

    let isCancelled = false

    const loadProfileAndTasks = async () => {
      setProfileLoading(true)
      setIsLoading(true)
      setError(null)
      setProfileError(null)

      // Load or create profile with subscription status
      const { data: profileRow, error: profileErr } = await supabase
        .from('profiles')
        .select('subscription_status')
        .eq('user_id', user.id)
        .single()

      if (!isCancelled) {
        if (profileErr && profileErr.code !== 'PGRST116') {
          // PGRST116: No rows found
          console.error(profileErr)
          setProfileError('Could not load profile.')
        } else if (profileRow) {
          setProfile(profileRow)
        } else {
          const { data: createdProfile, error: insertErr } = await supabase
            .from('profiles')
            .insert({ user_id: user.id, subscription_status: 'free' })
            .select('subscription_status')
            .single()

          if (insertErr) {
            console.error(insertErr)
            setProfileError('Could not create profile.')
          } else {
            setProfile(createdProfile)
          }
        }
      }

      const { data, error } = await supabase
        .from('todos')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })

      if (!isCancelled) {
        if (error) {
          console.error(error)
          setError('Could not load tasks. Please try again.')
        } else {
          setTasks(
            data.map((row) => ({
              id: row.id,
              text: row.text,
              completed: row.completed,
              createdAt: row.created_at,
            })),
          )
        }

        setIsLoading(false)
        setProfileLoading(false)
      }
    }

    loadProfileAndTasks()

    return () => {
      isCancelled = true
    }
  }, [user])

  const handleSubmit = async (event) => {
    event.preventDefault()
    const value = text.trim()
    if (!value) return

    if (!user || !profile || profile.subscription_status !== 'active') {
      setError('An active subscription is required to add tasks.')
      return
    }

    setIsSubmitting(true)
    setError(null)

    const { data, error } = await supabase
      .from('todos')
      .insert({ text: value, completed: false, user_id: user.id })
      .select()
      .single()

    if (error) {
      console.error(error)
      setError('Could not add task. Please try again.')
    } else if (data) {
      const task = {
        id: data.id,
        text: data.text,
        completed: data.completed,
        createdAt: data.created_at,
      }
      setTasks((current) => [task, ...current])
      setText('')
    }

    setIsSubmitting(false)
  }

  const toggleTask = async (id) => {
    const task = tasks.find((item) => item.id === id)
    if (!task) return

    const nextCompleted = !task.completed

    setTasks((current) =>
      current.map((item) =>
        item.id === id ? { ...item, completed: nextCompleted } : item,
      ),
    )

    const { error } = await supabase
      .from('todos')
      .update({ completed: nextCompleted })
      .eq('id', id)

    if (error) {
      console.error(error)
      setError('Could not update task. Changes may not be saved.')
      setTasks((current) =>
        current.map((item) =>
          item.id === id ? { ...item, completed: task.completed } : item,
        ),
      )
    }
  }

  const deleteTask = async (id) => {
    const previous = tasks
    setTasks((current) => current.filter((task) => task.id !== id))

    const { error } = await supabase.from('todos').delete().eq('id', id)

    if (error) {
      console.error(error)
      setError('Could not delete task. Please try again.')
      setTasks(previous)
    }
  }

  const handleAuthSubmit = async (event) => {
    event.preventDefault()
    setAuthError(null)

    const trimmedEmail = email.trim()
    const trimmedPassword = password.trim()
    if (!trimmedEmail || !trimmedPassword) {
      setAuthError('Please enter an email and password.')
      return
    }

    if (authMode === 'signin') {
      const { error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password: trimmedPassword,
      })

      if (error) {
        console.error(error)
        setAuthError(error.message || 'Could not sign in.')
      }
    } else {
      const { error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password: trimmedPassword,
      })

      if (error) {
        console.error(error)
        setAuthError(error.message || 'Could not sign up.')
      } else {
        setAuthMode('signin')
        setAuthError('Check your inbox to confirm your email, then sign in.')
      }
    }
  }

  const handleSignOut = async () => {
    await supabase.auth.signOut()
  }

  const handleUpgrade = () => {
    const checkoutUrl = import.meta.env.VITE_STRIPE_CHECKOUT_URL
    if (!checkoutUrl) {
      // Fallback: do nothing if not configured
      setProfileError('Upgrade link is not configured.')
      return
    }
    window.location.href = checkoutUrl
  }

  const hasTasks = tasks.length > 0
  const completedCount = tasks.filter((task) => task.completed).length
  const filteredTasks = tasks.filter((task) => {
    if (filter === 'completed') return task.completed
    if (filter === 'active') return !task.completed
    return true
  })

  const displayName =
    (user && (user.user_metadata?.full_name || user.email)) || ''
  const subscriptionStatus = profile?.subscription_status || 'free'
  const isSubscribed = subscriptionStatus === 'active'

  return (
    <div className="app">
      <main className="app-card">
        <header className="app-header">
          <div>
            <h1 className="app-title">Minimal Todo</h1>
            <p className="app-subtitle">
              {user
                ? 'Add tasks, check them off, and keep your day tidy.'
                : 'Sign in to keep your tasks in sync.'}
            </p>
          </div>
          {user ? (
            <div className="auth-user">
              {displayName ? (
                <span className="auth-user-name">{displayName}</span>
              ) : null}
              <span
                className={`auth-user-plan ${
                  isSubscribed ? 'auth-user-plan-pro' : 'auth-user-plan-free'
                }`}
              >
                {isSubscribed ? 'Pro' : 'Free'}
              </span>
              <button
                className="auth-signout"
                type="button"
                onClick={handleSignOut}
              >
                Sign out
              </button>
            </div>
          ) : null}
        </header>

        {authLoading ? (
          <section className="todo-body">
            <div className="todo-loading">Checking session…</div>
          </section>
        ) : !user ? (
          <section className="todo-body">
            {authError ? <div className="todo-error">{authError}</div> : null}
            <form className="auth-form" onSubmit={handleAuthSubmit}>
              <div className="auth-fields">
                <input
                  className="todo-input"
                  type="email"
                  placeholder="you@example.com"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
                <input
                  className="todo-input"
                  type="password"
                  placeholder="Password (min 6 characters)"
                  autoComplete={
                    authMode === 'signin' ? 'current-password' : 'new-password'
                  }
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </div>
              <button className="todo-add-button" type="submit">
                {authMode === 'signin' ? 'Sign in' : 'Create account'}
              </button>
            </form>
            <div className="auth-toggle">
              {authMode === 'signin' ? (
                <span>
                  New here?{' '}
                  <button
                    type="button"
                    className="auth-toggle-button"
                    onClick={() => {
                      setAuthError(null)
                      setAuthMode('signup')
                    }}
                  >
                    Create an account
                  </button>
                </span>
              ) : (
                <span>
                  Already have an account?{' '}
                  <button
                    type="button"
                    className="auth-toggle-button"
                    onClick={() => {
                      setAuthError(null)
                      setAuthMode('signin')
                    }}
                  >
                    Sign in instead
                  </button>
                </span>
              )}
            </div>
          </section>
        ) : (
          <>
            <nav className="dashboard-tabs">
              <button
                type="button"
                className={`dashboard-tab ${
                  view === 'todos' ? 'dashboard-tab-active' : ''
                }`}
                onClick={() => setView('todos')}
              >
                Todos
              </button>
              <button
                type="button"
                className={`dashboard-tab ${
                  view === 'profile' ? 'dashboard-tab-active' : ''
                }`}
                onClick={() => setView('profile')}
              >
                Profile
              </button>
            </nav>

            {view === 'profile' ? (
              <section className="todo-body">
                {profileError ? (
                  <div className="todo-error">{profileError}</div>
                ) : null}
                {profileLoading ? (
                  <div className="todo-loading">Loading profile…</div>
                ) : (
                  <>
                    <div className="profile-row">
                      <span className="profile-label">Email</span>
                      <span className="profile-value">{displayName}</span>
                    </div>
                    <div className="profile-row">
                      <span className="profile-label">Plan</span>
                      <span
                        className={`profile-pill ${
                          isSubscribed
                            ? 'profile-pill-pro'
                            : 'profile-pill-free'
                        }`}
                      >
                        {isSubscribed ? 'Pro' : 'Free'}
                      </span>
                    </div>
                    {!isSubscribed ? (
                      <div className="profile-upgrade">
                        <p className="profile-upgrade-text">
                          Unlock unlimited todos and priority sync with a Pro
                          subscription.
                        </p>
                        <button
                          type="button"
                          className="todo-add-button"
                          onClick={handleUpgrade}
                        >
                          Upgrade to Pro
                        </button>
                      </div>
                    ) : null}
                  </>
                )}
              </section>
            ) : (
              <>
                <form className="todo-form" onSubmit={handleSubmit}>
                  <input
                    className="todo-input"
                    type="text"
                    placeholder={
                      isSubscribed
                        ? 'What do you need to get done?'
                        : 'Upgrade to Pro to add todos'
                    }
                    value={text}
                    onChange={(event) => setText(event.target.value)}
                    disabled={isSubmitting || !isSubscribed}
                  />
                  <button
                    className="todo-add-button"
                    type="submit"
                    disabled={isSubmitting || !isSubscribed}
                  >
                    {isSubmitting ? 'Adding…' : 'Add'}
                  </button>
                </form>

                <section className="todo-body">
                  {error ? <div className="todo-error">{error}</div> : null}
                  {!isSubscribed ? (
                    <div className="subscription-hint">
                      <span>
                        You need an active subscription to create new todos.
                      </span>
                      <button
                        type="button"
                        className="auth-toggle-button"
                        onClick={() => setView('profile')}
                      >
                        Manage subscription
                      </button>
                    </div>
                  ) : null}
                  {isLoading ? (
                    <div className="todo-loading">Loading tasks…</div>
                  ) : hasTasks ? (
                    <>
                      <div className="todo-filters">
                        <button
                          type="button"
                          className={`todo-filter-button ${
                            filter === 'all'
                              ? 'todo-filter-button-active'
                              : ''
                          }`}
                          onClick={() => setFilter('all')}
                        >
                          All
                        </button>
                        <button
                          type="button"
                          className={`todo-filter-button ${
                            filter === 'completed'
                              ? 'todo-filter-button-active'
                              : ''
                          }`}
                          onClick={() => setFilter('completed')}
                        >
                          Completed
                        </button>
                        <button
                          type="button"
                          className={`todo-filter-button ${
                            filter === 'active'
                              ? 'todo-filter-button-active'
                              : ''
                          }`}
                          onClick={() => setFilter('active')}
                        >
                          Active
                        </button>
                      </div>
                      <ul className="todo-list">
                        {filteredTasks.map((task) => (
                          <li
                            key={task.id}
                            className={`todo-item ${
                              task.completed ? 'todo-item-completed' : ''
                            }`}
                          >
                            <label className="todo-item-main">
                              <input
                                type="checkbox"
                                checked={task.completed}
                                onChange={() => toggleTask(task.id)}
                              />
                              <span className="todo-text">{task.text}</span>
                            </label>
                            <button
                              className="todo-delete-button"
                              type="button"
                              onClick={() => deleteTask(task.id)}
                            >
                              Delete
                            </button>
                          </li>
                        ))}
                      </ul>
                      <footer className="todo-footer">
                        <span className="todo-count">
                          {tasks.length} task{tasks.length === 1 ? '' : 's'}
                        </span>
                        {completedCount > 0 ? (
                          <span className="todo-completed">
                            {completedCount} completed
                          </span>
                        ) : null}
                      </footer>
                    </>
                  ) : (
                    <div className="todo-empty">
                      <p>No tasks yet.</p>
                      <p className="todo-empty-sub">
                        Start by adding something you want to get done.
                      </p>
                    </div>
                  )}
                </section>
              </>
            )}
          </>
        )}
      </main>
    </div>
  )
}

export default App
