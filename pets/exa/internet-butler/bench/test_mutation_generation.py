import ast
import unittest
from mutation_generation import candidates

class GenerationTests(unittest.TestCase):
    def test_deterministic_unique_and_compilable(self):
        src = 'def f(x,y):\n    return 0 <= x < 5 and not y or False\n'
        rows,total = candidates(src)
        self.assertEqual((rows,total),candidates(src))
        self.assertGreaterEqual(total,7)
        self.assertEqual(len({n for n,_ in rows}),len(rows))
        self.assertEqual(len({ast.dump(ast.parse(s)) for _,s in rows}),len(rows))
        for _,s in rows:
            compile(s,'<test>','exec')
            self.assertNotEqual(ast.dump(ast.parse(s)),ast.dump(ast.parse(src)))

    def test_utf8_offsets_and_strings(self):
        src='def f(ä):\n    return "x <= y" if ä <= 1 else False\n'
        rows,_=candidates(src)
        self.assertTrue(any('ä < 1' in s for _,s in rows))
        self.assertTrue(all('"x <= y"' in s for _,s in rows))

    def test_structural_exclusion_and_truncation(self):
        src='def f(x):\n    return x <= 1 and True\n'
        rows,total=candidates(src,exclude=['def f(x):\n    return x < 1 and True\n'])
        self.assertFalse(any('x < 1' in s for _,s in rows))
        small,n=candidates(src,exclude=['def f(x):\n    return x < 1 and True\n'],limit=1)
        self.assertEqual(n,total)
        self.assertEqual(small,rows[:1])

    def test_refuse_invalid_bounds(self):
        for n in (False,0,257,1.0):
            with self.assertRaises(ValueError):candidates('x=True',limit=n)
        with self.assertRaises(ValueError):candidates('x'*131073)

if __name__=='__main__':unittest.main()
