import React, { StrictMode, Suspense, useState } from 'react'
import { QueryClient } from '@tanstack/query-core'
import {
  type UseSuspenseQueryOptions,
  useSuspenseQuery,
} from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import {
  type PrimitiveAtom,
  Provider,
  atom,
  useAtom,
  useAtomValue,
  useSetAtom,
} from 'jotai'
import { ErrorBoundary } from 'react-error-boundary'
import { vi } from 'vitest'
import { atomWithSuspenseQuery } from '../src'

let originalConsoleError: typeof console.error

beforeEach(() => {
  originalConsoleError = console.error
  console.error = vi.fn()
})
afterEach(() => {
  console.error = originalConsoleError
})

it('suspense basic, suspends', async () => {
  let resolve = () => {}
  const countAtom = atomWithSuspenseQuery(() => ({
    queryKey: ['test1', 'suspends'],
    queryFn: async () => {
      await new Promise<void>((r) => (resolve = r))
      return { response: { count: 0 } }
    },
  }))
  const Counter = () => {
    const [{ data }] = useAtom(countAtom)
    return (
      <>
        <div>count: {data.response.count}</div>
      </>
    )
  }

  const { findByText } = render(
    <StrictMode>
      <Suspense fallback="Loading...">
        <Counter />
      </Suspense>
    </StrictMode>
  )

  await findByText('Loading...')
  resolve()
  await findByText('count: 0')
})

it('query refetch', async () => {
  const mockFetch = vi.fn((response: { message: string }) => ({
    response,
  }))
  let resolve = () => {}
  const greetingAtom = atomWithSuspenseQuery(() => ({
    queryKey: ['test3'],
    queryFn: async () => {
      await new Promise<void>((r) => (resolve = r))
      const response = mockFetch({ message: 'helloWorld' })
      return response
    },
  }))
  const Greeting = () => {
    const [{ data, refetch }] = useAtom(greetingAtom)

    return (
      <>
        <div>message: {data?.response.message}</div>
        <button onClick={() => refetch?.()}>refetch</button>
      </>
    )
  }

  const { findByText, getByText } = render(
    <StrictMode>
      <Suspense fallback="loading">
        <Greeting />
      </Suspense>
    </StrictMode>
  )

  await findByText('loading')
  resolve()
  await findByText('message: helloWorld')
  expect(mockFetch).toBeCalledTimes(1)

  fireEvent.click(getByText('refetch'))
  await expect(() => findByText('loading')).rejects.toThrow() //refetch implementation in tanstack doesn't trigger loading state
  resolve()
  await findByText('message: helloWorld')
  expect(mockFetch).toBeCalledTimes(2) //this ensures we are actually running the query function again
})

describe('intialData test', () => {
  it('query with initialData test', async () => {
    const mockFetch = vi.fn((response) => ({ response }))
    let resolve = () => {}

    const countAtom = atomWithSuspenseQuery(() => ({
      queryKey: ['initialData_count1'],
      queryFn: async () => {
        await new Promise<void>((r) => (resolve = r))
        return mockFetch({ count: 10 })
      },
      initialData: { response: { count: 0 } },
      initialDataUpdatedAt: 0,
    }))
    const Counter = () => {
      const [countData] = useAtom(countAtom)
      const { data, isError } = countData

      if (isError) {
        return <>errored</>
      }

      const count = data?.response.count
      return (
        <>
          <div>count: {count}</div>
        </>
      )
    }

    const { findByText } = render(
      <StrictMode>
        <Suspense fallback="loading">
          <Counter />
        </Suspense>
      </StrictMode>
    )

    // NOTE: the atom is never loading
    await expect(() => findByText('loading')).rejects.toThrow()
    await findByText('count: 0')
    resolve()
    await findByText('count: 10')
    expect(mockFetch).toHaveBeenCalledTimes(1)
  })

  it('query with initialData test with dependency', async () => {
    const mockFetch = vi.fn((response) => ({ response }))
    let resolve = () => {}
    const numberAtom = atom(10)
    const countAtom = atomWithSuspenseQuery((get) => ({
      queryKey: ['initialData_count1', get(numberAtom)],
      queryFn: async ({ queryKey: [, myNumber] }) => {
        await new Promise<void>((r) => (resolve = r))
        return mockFetch({ count: myNumber })
      },
      initialData: { response: { count: 0 } },
      initialDataUpdatedAt: 0,
    }))
    const Counter = () => {
      const [countData] = useAtom(countAtom)
      const { data, isError } = countData
      if (isError) {
        return <>errored</>
      }
      const count = data?.response.count
      return (
        <>
          <div>count: {count}</div>
        </>
      )
    }

    const Increment = () => {
      const setNumber = useSetAtom(numberAtom)
      return <button onClick={() => setNumber((n) => n + 1)}>increment</button>
    }
    const { findByText } = render(
      <StrictMode>
        <Suspense fallback="loading">
          <Counter />
        </Suspense>
        <Increment />
      </StrictMode>
    )
    // NOTE: the atom is never loading
    await expect(() => findByText('loading')).rejects.toThrow()
    await findByText('count: 0')
    resolve()
    await findByText('count: 10')
    expect(mockFetch).toHaveBeenCalledTimes(1)
    await findByText('increment')
    fireEvent.click(await findByText('increment'))
    await findByText('count: 0')
    resolve()
    await findByText('count: 11')
    expect(mockFetch).toHaveBeenCalledTimes(2)
  })
})

it('query dependency test', async () => {
  const baseCountAtom = atom(0)
  const incrementAtom = atom(null, (_get, set) =>
    set(baseCountAtom, (c) => c + 1)
  )
  let resolve = () => {}
  const countAtom = atomWithSuspenseQuery((get) => ({
    queryKey: ['count_with_dependency', get(baseCountAtom)],
    queryFn: async () => {
      await new Promise<void>((r) => (resolve = r))
      return { response: { count: get(baseCountAtom) } }
    },
  }))

  const Counter = () => {
    const [{ data }] = useAtom(countAtom)

    return (
      <>
        <div>count: {data.response.count}</div>
      </>
    )
  }

  const Controls = () => {
    const [, increment] = useAtom(incrementAtom)
    return <button onClick={increment}>increment</button>
  }

  const { getByText, findByText } = render(
    <StrictMode>
      <Suspense fallback={'loading'}>
        <Counter />
      </Suspense>
      <Controls />
    </StrictMode>
  )

  await findByText('loading')
  resolve()
  await findByText('count: 0')

  fireEvent.click(getByText('increment'))
  await findByText('loading')
  resolve()
  await findByText('count: 1')
})

it('query expected QueryCache test', async () => {
  const queryClient = new QueryClient()
  let resolve = () => {}
  const countAtom = atomWithSuspenseQuery(
    () => ({
      queryKey: ['count6'],
      queryFn: async () => {
        await new Promise<void>((r) => (resolve = r))
        return { response: { count: 0 } }
      },
    }),
    () => queryClient
  )
  const Counter = () => {
    const [{ data }] = useAtom(countAtom)

    return (
      <>
        <div>count: {data.response.count}</div>
      </>
    )
  }

  const { findByText } = render(
    <StrictMode>
      <Suspense fallback="loading">
        <Counter />
      </Suspense>
    </StrictMode>
  )

  await findByText('loading')
  resolve()
  await findByText('count: 0')
  expect(queryClient.getQueryCache().getAll().length).toBe(1)
})

describe('error handling', () => {
  it('can catch error in error boundary', async () => {
    let resolve = () => {}
    const countAtom = atomWithSuspenseQuery(() => ({
      queryKey: ['catch'],
      retry: false,
      queryFn: async (): Promise<{ response: { count: number } }> => {
        await new Promise<void>((r) => (resolve = r))
        throw new Error('fetch error')
      },
    }))
    const Counter = () => {
      const [{ data }] = useAtom(countAtom)
      return <div>count: {data.response.count}</div>
    }
    const { findByText } = render(
      <StrictMode>
        <ErrorBoundary fallback={<>errored</>}>
          <Suspense fallback={'loading'}>
            <Counter />
          </Suspense>
        </ErrorBoundary>
      </StrictMode>
    )
    await findByText('loading')
    resolve()
    await findByText('errored')
  })
  it('can recover from error', async () => {
    let count = -1
    let willThrowError = false
    let resolve = () => {}
    const countAtom = atomWithSuspenseQuery(() => ({
      queryKey: ['error test', 'count2'],
      retry: false,
      queryFn: async () => {
        willThrowError = !willThrowError
        ++count
        await new Promise<void>((r) => (resolve = r))
        if (willThrowError) {
          throw new Error('fetch error')
        }
        return { response: { count } }
      },
      throwOnError: true,
    }))
    const Counter = () => {
      const [{ data, refetch, error, isFetching }] = useAtom(countAtom)

      if (error && !isFetching) {
        throw error
      }

      return (
        <>
          <div>count: {data?.response.count}</div>
          <button onClick={() => refetch()}>refetch</button>
        </>
      )
    }

    const FallbackComponent: React.FC<{ resetErrorBoundary: () => void }> = ({
      resetErrorBoundary,
    }) => {
      const refresh = useSetAtom(countAtom)
      return (
        <>
          <h1>errored</h1>
          <button
            onClick={() => {
              refresh()
              resetErrorBoundary()
            }}>
            retry
          </button>
        </>
      )
    }
    const App = () => {
      return (
        <Provider>
          <ErrorBoundary FallbackComponent={FallbackComponent}>
            <Suspense fallback="loading">
              <Counter />
            </Suspense>
          </ErrorBoundary>
        </Provider>
      )
    }
    const { findByText, getByText } = render(<App />)
    await findByText('loading')
    resolve()
    await findByText('errored')
    fireEvent.click(getByText('retry'))
    await findByText('loading')
    resolve()
    await findByText('count: 1')
    fireEvent.click(getByText('refetch'))
    resolve()
    await findByText('errored')
    fireEvent.click(getByText('retry'))
    resolve()
    await findByText('count: 3')
  })
})

it('renews the result when the query changes and a non stale cache is available', async () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: 5 * 60 * 1000 } },
  })
  queryClient.setQueryData([2], 2)

  const currentCountAtom = atom(1)

  const countAtom = atomWithSuspenseQuery(
    (get) => {
      const currentCount = get(currentCountAtom)
      return {
        queryKey: [currentCount],
        queryFn: () => currentCount,
      }
    },
    () => queryClient
  )

  const Counter = () => {
    const setCurrentCount = useSetAtom(currentCountAtom)
    const [{ data }] = useAtom(countAtom)

    return (
      <>
        <button onClick={() => setCurrentCount(2)}>Set count to 2</button>
        <div>count: {data}</div>
      </>
    )
  }

  const { findByText } = render(
    <StrictMode>
      <Suspense fallback={'loading'}>
        <Counter />
      </Suspense>
    </StrictMode>
  )
  await findByText('loading')
  await findByText('count: 1')
  fireEvent.click(await findByText('Set count to 2'))
  await expect(() => findByText('loading')).rejects.toThrow()
  await findByText('count: 2')
})

it('on reset, throws suspense', async () => {
  const queryClient = new QueryClient()
  let count = 0
  let resolve = () => {}
  const countAtom = atomWithSuspenseQuery(
    () => ({
      queryKey: ['test1', count],
      queryFn: async () => {
        await new Promise<void>((r) => (resolve = r))
        count++
        return { response: { count } }
      },
    }),
    () => queryClient
  )
  const Counter = () => {
    const [{ data }] = useAtom(countAtom)
    return (
      <>
        <div>count: {data.response.count}</div>
        <button
          onClick={() => queryClient.resetQueries({ queryKey: ['test1'] })}>
          reset
        </button>
      </>
    )
  }

  const { findByText, getByText } = render(
    <StrictMode>
      <Suspense fallback="loading">
        <Counter />
      </Suspense>
    </StrictMode>
  )

  await findByText('loading')
  resolve()
  await findByText('count: 1')
  fireEvent.click(getByText('reset'))
  await findByText('loading')
  resolve()
  await findByText('count: 2')
})

// https://github.com/jotaijs/jotai-tanstack-query/pull/40
it(`ensure that setQueryData for an inactive query updates its atom state`, async () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        refetchOnMount: false,
      },
    },
  })

  const extraKey = 'uniqueKey'
  const pageAtom = atom(1)

  const queryFn = vi.fn(() => {
    return Promise.resolve('John Doe')
  })

  const userAtom = atomWithSuspenseQuery(
    () => {
      return {
        queryKey: [extraKey],
        queryFn: async () => {
          const name = await queryFn()
          return { response: { name } }
        },
      }
    },
    () => queryClient
  )

  const User = () => {
    const [
      {
        data: {
          response: { name },
        },
      },
    ] = useAtom(userAtom)

    return <>Name: {name}</>
  }

  const Controls = () => {
    const [, setPage] = useAtom(pageAtom)
    return (
      <>
        <button onClick={() => setPage(1)}>Set page 1</button>
        <button onClick={() => setPage(2)}>Set page 2</button>
      </>
    )
  }

  const App = () => {
    const [page] = useAtom(pageAtom)
    return (
      <>
        <Suspense fallback="loading">{page === 1 && <User />}</Suspense>
        <Controls />
      </>
    )
  }

  const { findByText } = render(
    <StrictMode>
      <App />
    </StrictMode>
  )

  await findByText('loading')
  await findByText('Name: John Doe')
  fireEvent.click(await findByText('Set page 2'))
  queryClient.setQueryData([extraKey], { response: { name: 'Alex Smith' } })
  fireEvent.click(await findByText('Set page 1'))
  await expect(() => findByText('loading')).rejects.toThrow()
  await findByText('Name: Alex Smith')
})

describe.each<{
  api: string
  createUseData(params: {
    getOptions: (
      id: number
    ) => UseSuspenseQueryOptions<string> & { queryFn: () => Promise<string> }
    idAtom: PrimitiveAtom<number>
    queryClient: QueryClient
  }): () => string
}>([
  {
    api: 'atomWithSuspenseQuery',
    createUseData({ getOptions, idAtom, queryClient }) {
      const dataAtom = atomWithSuspenseQuery(
        (get) => getOptions(get(idAtom)),
        () => queryClient
      )
      return () => useAtomValue(dataAtom).data
    },
  },
  {
    api: 'useSuspenseQuery',
    createUseData({ getOptions, idAtom, queryClient }) {
      return () => {
        const { data } = useSuspenseQuery(
          getOptions(useAtomValue(idAtom)),
          queryClient
        )
        return data
      }
    },
  },
])('staleTime under suspense with $api', ({ createUseData }) => {
  const renderData = (
    queryParams: Pick<
      UseSuspenseQueryOptions<string>,
      'staleTime' | 'initialData' | 'initialDataUpdatedAt'
    > = {}
  ) => {
    const queryClient = new QueryClient()
    const queryFn = vi.fn(async (id: number) => `id: ${id}`)
    const idAtom = atom(1)
    const useData = createUseData({
      getOptions: (id) => ({
        queryKey: ['data', id],
        queryFn: () => queryFn(id),
        ...queryParams,
      }),
      idAtom,
      queryClient,
    })

    const Data = () => <div>{useData()}</div>
    const App = () => {
      const [shown, setShown] = useState(true)
      const setId = useSetAtom(idAtom)
      return (
        <>
          <button onClick={() => setShown((s) => !s)}>
            {shown ? 'unmount' : 'mount'}
          </button>
          <button onClick={() => setId(2)}>switch to id 2</button>
          {shown && (
            <Suspense fallback="loading">
              <Data />
            </Suspense>
          )}
        </>
      )
    }

    render(
      <StrictMode>
        <App />
      </StrictMode>
    )

    return {
      queryFn,
      unmount: () => fireEvent.click(screen.getByText('unmount')),
      mount: () => fireEvent.click(screen.getByText('mount')),
      switchToId2: () => fireEvent.click(screen.getByText('switch to id 2')),
      findData: (data: string) => screen.findByText(data),
    }
  }

  afterEach(() => {
    vi.useRealTimers()
  })

  it.each([
    ['0', 0],
    ['() => 0', () => 0],
  ])('fetches once on mount with staleTime: %s', async (_, staleTime) => {
    const app = renderData({ staleTime })

    await app.findData('id: 1')
    expect(app.queryFn).toHaveBeenCalledTimes(1)
  })

  it.each([
    ["'static'", 'static' as const],
    ['() => Infinity', () => Infinity],
  ])(
    'does not fetch again on a remount 2 seconds later with staleTime: %s',
    async (_, staleTime) => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      const app = renderData({ staleTime })

      await app.findData('id: 1')
      app.unmount()
      vi.advanceTimersByTime(2000)
      app.mount()
      await app.findData('id: 1')
      expect(app.queryFn).toHaveBeenCalledTimes(1)
    }
  )

  it('fetches the new query once when a dependency changes', async () => {
    const app = renderData()

    await app.findData('id: 1')
    app.switchToId2()
    await app.findData('id: 2')
    expect(app.queryFn.mock.calls).toEqual([[1], [2]])
  })

  it('does not fetch on mount with initialData and staleTime: 0', async () => {
    const app = renderData({ staleTime: 0, initialData: 'initial' })

    await app.findData('initial')
    expect(app.queryFn).toHaveBeenCalledTimes(0)
  })

  it('fetches on mount with initialData older than the minimum staleTime', async () => {
    const app = renderData({ initialData: 'initial', initialDataUpdatedAt: 0 })

    await app.findData('id: 1')
    expect(app.queryFn).toHaveBeenCalledTimes(1)
  })
})
