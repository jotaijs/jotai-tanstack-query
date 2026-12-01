import React, { StrictMode, Suspense } from 'react'
import { QueryClient } from '@tanstack/query-core'
import { useSuspenseInfiniteQuery } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { useAtom, useAtomValue } from 'jotai'
import { vi } from 'vitest'
import { atomWithSuspenseInfiniteQuery } from '../src'

it('suspense basic, suspends', async () => {
  let resolve = () => {}
  type DataResponse = {
    response: {
      count: number
    }
  }
  const countAtom = atomWithSuspenseInfiniteQuery<DataResponse>(() => ({
    getNextPageParam: (lastPage) => {
      const nextPageParam = lastPage.response.count + 1
      return nextPageParam
    },
    initialPageParam: 1,
    queryKey: ['test1'],
    queryFn: async ({ pageParam }) => {
      await new Promise<void>((r) => (resolve = r))
      return { response: { count: pageParam as number } }
    },
  }))
  const Counter = () => {
    const [countData] = useAtom(countAtom)
    const { data, fetchNextPage } = countData
    return (
      <>
        <div>count: {data?.pages?.[data.pages.length - 1]?.response.count}</div>
        <button
          onClick={() => {
            fetchNextPage()
          }}>
          fetchNextPage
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

  fireEvent.click(getByText('fetchNextPage'))
  await expect(() => findByText('loading')).rejects.toThrow() //refetch implementation in tanstack doesn't trigger loading state
  resolve()
  await findByText('count: 2')
})

describe.each<{
  api: string
  createUsePages(params: {
    options: {
      queryKey: string[]
      queryFn: () => Promise<string>
      initialPageParam: number
      getNextPageParam: () => undefined
      staleTime: number
    }
    queryClient: QueryClient
  }): () => string[]
}>([
  {
    api: 'atomWithSuspenseInfiniteQuery',
    createUsePages({ options, queryClient }) {
      const pagesAtom = atomWithSuspenseInfiniteQuery(
        () => options,
        () => queryClient
      )
      return () => useAtomValue(pagesAtom).data.pages
    },
  },
  {
    api: 'useSuspenseInfiniteQuery',
    createUsePages({ options, queryClient }) {
      return () => {
        return useSuspenseInfiniteQuery(options, queryClient).data.pages
      }
    },
  },
])('staleTime under suspense with $api', ({ createUsePages }) => {
  it('fetches once on mount with staleTime: 0', async () => {
    const queryFn = vi.fn(async () => 'page')
    const usePages = createUsePages({
      options: {
        queryKey: ['pages'],
        queryFn,
        initialPageParam: 0,
        getNextPageParam: () => undefined,
        staleTime: 0,
      },
      queryClient: new QueryClient(),
    })
    const Pages = () => <div>{usePages().join()}</div>

    render(
      <StrictMode>
        <Suspense fallback="loading">
          <Pages />
        </Suspense>
      </StrictMode>
    )

    await screen.findByText('page')
    expect(queryFn).toHaveBeenCalledTimes(1)
  })
})
