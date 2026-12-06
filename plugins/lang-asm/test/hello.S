/* Portable hello world in GNU as; the C preprocessor selects the architecture. */
#if defined(__x86_64__)
    .globl _start
    .text
_start:
    movq $1, %rax
    movq $1, %rdi
    leaq msg(%rip), %rsi
    movq $len, %rdx
    syscall
    movq $60, %rax
    xorq %rdi, %rdi
    syscall
#elif defined(__aarch64__)
    .globl _start
    .text
_start:
    mov x0, #1
    adr x1, msg
    mov x2, #len
    mov x8, #64
    svc #0
    mov x0, #0
    mov x8, #93
    svc #0
#else
#error "unsupported architecture"
#endif
    .section .rodata
msg:
    .ascii "Hello, Assembly!\n"
    len = . - msg
